// @vitest-environment jsdom
import { MACHINE_STATUSES, MACHINES, STATUS_COLORS } from '@twin/shared';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SimulationEngine } from '@twin/shared/engine/engine';

/** Set before anything is imported: the stores read them as they load. */
vi.hoisted(() => {
  const g = globalThis as unknown as Record<string, unknown>;
  g.IS_REACT_ACT_ENVIRONMENT = true;
  g.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  });
  g.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  g.WebSocket = class {
    close() {}
  };
});
// There is no WebGL here. What the 3D view does is tested in the other files.
vi.mock('../src/scene/Scene', () => ({ default: () => <div data-testid="scene" /> }));

const { App } = await import('../src/App');
const { useToasts } = await import('../src/api');
const { STATUS } = await import('../src/components/ui');
const { SECTIONS } = await import('../src/nav');
const { useLive } = await import('../src/store/live');
const { useUi } = await import('../src/store/ui');

let warm: SimulationEngine;
let engine: SimulationEngine;
let root: Root;
let host: HTMLElement;
const sent: { path: string; body: Record<string, unknown> }[] = [];
const pristine = useUi.getState();

/** Shows the present state of the simulation, as a message from the server would. */
const publish = () =>
  act(() => useLive.setState({ live: engine.live({ running: true, speed: 1 }, 10), connection: 'open' }));
const ui = () => useUi.getState();
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))));

/** A visible control by its name, as a screen reader would give it. */
const nameOf = (e: Element) => (e.getAttribute('aria-label') ?? e.textContent ?? '').trim();
const buttons = (within: ParentNode = host) => [...within.querySelectorAll('button')];
function button(name: string, within: ParentNode = host): HTMLButtonElement {
  const found = buttons(within).find((b) => nameOf(b) === name);
  if (!found) throw new Error(`No button "${name}". There are: ${buttons(within).map(nameOf).join(', ')}`);
  return found;
}
const region = (label: string) => host.querySelector<HTMLElement>(`[aria-label="${label}"]`);
const click = (e: Element) => act(() => e.dispatchEvent(new MouseEvent('click', { bubbles: true })));
const press = (key: string, on: EventTarget = window) =>
  act(() => on.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
async function waitFor(done: () => boolean): Promise<void> {
  for (let i = 0; !done(); i++) {
    if (i > 200) throw new Error(`Not shown: ${host.textContent?.slice(0, 300)}`);
    await settle();
  }
}

beforeAll(() => {
  warm = SimulationEngine.create(7);
  warm.runFor(30);
  warm.drainEvents();
});

beforeEach(async () => {
  engine = warm.clone();
  sent.length = 0;
  vi.stubGlobal('fetch', (path: string, init?: { method?: string; body?: string }) => {
    if (init?.method !== 'POST') return new Promise(() => undefined);
    const body = JSON.parse(init.body ?? '{}') as Record<string, unknown>;
    sent.push({ path, body });
    const id = /machines\/([^/]+)\/actions/.exec(path)?.[1];
    if (id && body.action === 'recover') engine.recoverMachine(id);
    if (id && body.action === 'fail') engine.failMachine(id);
    return Promise.resolve(new Response('{}', { status: 200 }));
  });
  localStorage.clear();
  useUi.setState(pristine, true);
  useToasts.setState({ list: [] });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  publish();
  await act(async () => root.render(<App />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('navigation', () => {
  it('has five primary items, each with an icon and one word', () => {
    const items = buttons(region('Main')!);
    expect(items.map(nameOf)).toEqual(['Factory', 'Production', 'Logistics', 'Analytics', 'More']);
    for (const b of items) expect(b.querySelector('svg[aria-hidden]')).not.toBeNull();
  });

  it('marks the current section for assistive technology', () => {
    const current = () =>
      buttons(region('Main')!)
        .filter((b) => b.getAttribute('aria-current') === 'page')
        .map(nameOf);
    expect(current()).toEqual(['Factory']);
    click(button('Logistics', region('Main')!));
    expect(current()).toEqual(['Logistics']);
  });

  it('More opens, closes with Escape, and gives the focus back', () => {
    const nav = region('Main')!;
    const more = button('More', nav);
    expect(more.getAttribute('aria-expanded')).toBe('false');
    click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    const list = nav.querySelector('ul')!;
    expect(list).not.toBeNull();
    press('Escape', list.querySelector('button')!);
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(more);
  });

  it('every page can be reached by clicking, and opens', async () => {
    for (const s of SECTIONS) {
      for (const [i, p] of s.pages.entries()) {
        const nav = region('Main')!;
        click(button(s.label, nav));
        if (s.id === 'more')
          click([...nav.querySelectorAll('ul button')].find((b) => nameOf(b).startsWith(p.label))!);
        else if (i > 0) {
          await waitFor(() => region(s.label) !== null);
          click(button(p.label, region(s.label)!));
        }
        expect(ui().module, p.label).toBe(p.id);
        if (p.id !== 'twin') await waitFor(() => host.querySelector('main h2') !== null);
        expect(host.textContent, p.label).not.toContain('failed to load');
      }
    }
  }, 60_000);

  it('does not have the things left out on purpose: vehicle tracking and replay', () => {
    const all = SECTIONS.flatMap((s) => s.pages.map((p) => p.label)).join(' ');
    expect(all).not.toMatch(/vehicle|track|replay|timeline|rewind/i);
  });

  it('has a name for every button', async () => {
    const check = () => {
      for (const b of buttons()) expect(nameOf(b), b.outerHTML.slice(0, 120)).not.toBe('');
    };
    act(() => ui().selectMachine('WVG-03'));
    act(() => ui().setDetails(true));
    act(() => ui().setFlowMode('live'));
    check();
    for (const id of ['logistics', 'machines', 'alarms', 'settings'] as const) {
      act(() => ui().setModule(id));
      await waitFor(() => host.querySelector('main h2') !== null);
      check();
    }
  });
});

describe('key figures', () => {
  it('shows four, with labels', () => {
    const kpis = buttons(region('Key figures')!);
    expect(kpis.map((b) => b.querySelector('span > span')!.textContent)).toEqual([
      'Production',
      'OEE',
      'Running',
      'Alarms',
    ]);
  });

  it('come from the simulation', () => {
    const shown = () => buttons(region('Key figures')!).map((b) => b.textContent!);
    const alarms = () => Number(shown()[3]!.replace('Alarms', ''));
    const before = alarms();
    engine.failMachine('WVG-03');
    publish();
    expect(alarms()).toBe(before + 1);
    const running = Object.values(useLive.getState().live!.machines).filter((m) => m.status === 'RUNNING');
    expect(shown()[2]).toBe(`Running${running.length}/ ${MACHINES.length}`);
  });
});

describe('selection', () => {
  it('nothing covers the 3D view until something is selected', () => {
    expect(region('Selection')).toBeNull();
    expect(region('Material flow')?.tagName).not.toBe('SECTION');
  });

  it('a machine shows the essentials only', () => {
    act(() => ui().selectMachine('WVG-03'));
    const panel = region('Selection')!;
    const live = useLive.getState().live!.machines['WVG-03']!;
    expect(panel.querySelector('h2')!.textContent).toBe('WVG-03');
    expect(panel.textContent).toContain(STATUS[live.status].label);
    expect([...panel.querySelectorAll('dt')].map((d) => d.textContent)).toEqual(['OEE', 'Rate']);
    expect(panel.textContent!.length).toBeLessThan(140);
    expect(panel.querySelector('[role=tab]')).toBeNull();
  });

  it('opens and closes the details', () => {
    act(() => ui().selectMachine('WVG-03'));
    click(button('Details', region('Selection')!));
    expect(ui().details).toBe(true);
    for (const t of ['Overview', 'Sensors', 'Production', 'Alarms', 'Maintenance', 'History'])
      expect(region('Selection')!.textContent).toContain(t);
    click(button('Less', region('Selection')!));
    expect(ui().details).toBe(false);
    click(button('Close', region('Selection')!));
    expect(region('Selection')).toBeNull();
  });

  it('Escape steps back: the details, then the machine', () => {
    act(() => ui().selectMachine('WVG-03'));
    act(() => ui().setDetails(true));
    press('Escape');
    expect([ui().details, ui().machineId]).toEqual([false, 'WVG-03']);
    press('Escape');
    expect(ui().machineId).toBeNull();
    expect(ui().entered, 'stays in the building').toBe('F2');
  });

  it('details stay open from one machine to the next, but not out to a place', () => {
    act(() => ui().selectMachine('WVG-03'));
    act(() => ui().setDetails(true));
    act(() => ui().selectMachine('WVG-04'));
    expect(ui().details).toBe(true);
    act(() => ui().selectDepartment('WVG'));
    expect(ui().details).toBe(false);
  });

  it('selecting a machine from a page leads to it in 3D', async () => {
    act(() => ui().setModule('machines'));
    await waitFor(() => host.textContent!.includes('WVG-03'));
    click(buttons().find((b) => b.textContent!.includes('WVG-03'))!);
    expect(ui()).toMatchObject({ module: 'twin', entered: 'F2', floorId: 'F2-2', machineId: 'WVG-03' });
  });

  it('a fault is shown in words and can be recovered from the card', async () => {
    engine.failMachine('WVG-03');
    publish();
    act(() => ui().selectMachine('WVG-03'));
    const panel = () => region('Selection')!;
    expect(panel().textContent).toContain('Fault');
    expect(panel().textContent).not.toContain('No alarm');
    click(button('Recover', panel()));
    await settle();
    expect(sent).toEqual([{ path: '/api/machines/WVG-03/actions', body: { action: 'recover' } }]);
    publish();
    expect(panel().textContent).toContain('No alarm');
    expect(buttons(panel()).map(nameOf)).not.toContain('Recover');
  });

  it('a door shows its state and where it leads, and its fault is simulated from the card', async () => {
    act(() => ui().selectDoor('F2-E'));
    const panel = () => region('Selection')!;
    expect(panel().querySelector('h2')!.textContent).toBe('F2-E');
    expect([...panel().querySelectorAll('dt')].map((d) => d.textContent)).toEqual(['Building', 'Connects']);
    expect(panel().textContent!.length).toBeLessThan(200);
    click(button('Simulate fault', panel()));
    expect(sent).toEqual([]);
    const kinds = panel().querySelector('[role=group][aria-label="Simulated fault"]')!;
    expect(buttons(kinds as HTMLElement).map(nameOf)).toEqual([
      'Motor failure',
      'Power failure',
      'Door jammed',
      'Sensor failure',
    ]);
    click(button('Door jammed', panel()));
    await settle();
    expect(sent).toEqual([
      { path: '/api/doors/F2-E/actions', body: { action: 'fault', fault: 'DOOR_JAMMED' } },
    ]);
    engine.setDoorFault('F2-E', 'DOOR_JAMMED');
    publish();
    expect(panel().textContent).toContain('Fault');
    expect(panel().textContent).toContain('Door jammed');
    click(button('Recover', panel()));
    await settle();
    expect(sent.at(-1)).toEqual({ path: '/api/doors/F2-E/actions', body: { action: 'recover' } });
    click(button('Close', panel()));
    expect(ui().doorId).toBeNull();
  });
});

describe('status', () => {
  it('is an icon and a word, never a colour alone', () => {
    expect(MACHINE_STATUSES.map((s) => STATUS[s].label)).toEqual([
      'Running',
      'Idle',
      'Warning',
      'Paused',
      'Fault',
      'Maintenance',
      'Offline',
    ]);
    expect(new Set(MACHINE_STATUSES.map((s) => STATUS[s].icon)).size).toBe(MACHINE_STATUSES.length);
    expect(new Set(MACHINE_STATUSES.map((s) => STATUS_COLORS[s])).size).toBe(MACHINE_STATUSES.length);
    const icons = region('Machines by status')!.querySelectorAll('[role=img]');
    expect([...icons].map(nameOf)).toEqual(MACHINE_STATUSES.map((s) => STATUS[s].label));
  });
});

describe('3D toolbar', () => {
  const bar = () => host.querySelector('[role=toolbar]')!;

  it('has an icon, a name and a tooltip for each control', () => {
    expect(buttons(bar()).map(nameOf)).toEqual([
      'Reset camera',
      'Top view',
      'Isometric view',
      'Floor',
      'Building cutaway',
      'Material flow',
      'Bottlenecks',
      'Labels',
      'Lighting',
      'Graphics quality',
    ]);
    for (const b of buttons(bar())) {
      expect(b.querySelector('svg'), nameOf(b)).not.toBeNull();
      expect(b.parentElement!.querySelector('.tip')!.textContent).toBe(nameOf(b));
    }
  });

  it('moves the camera', () => {
    const tick = ui().cameraTick;
    click(button('Top view', bar()));
    expect(ui().preset).toBe('top');
    expect(button('Top view', bar()).getAttribute('aria-pressed')).toBe('true');
    click(button('Isometric view', bar()));
    expect(ui().preset).toBe('iso');
    click(button('Reset camera', bar()));
    expect(ui().cameraTick).toBe(tick + 3);
  });

  it('chooses a floor, and opens up a building', () => {
    expect(button('Building cutaway', bar()).disabled, 'no building chosen').toBe(true);
    click(button('Floor', bar()));
    click(button('Factory 2 · Floor 2', bar()));
    expect(ui()).toMatchObject({ entered: 'F2', floorId: 'F2-2' });
    click(button('Building cutaway', bar()));
    expect(ui().showShell).toBe(true);
    act(() => ui().selectBuilding('F3'));
    click(button('Building cutaway', bar()));
    expect(ui().entered).toBe('F3');
  });

  it('keeps the lighting and graphics presets', () => {
    click(button('Lighting', bar()));
    click(button('Night', bar()));
    expect(ui().lighting).toBe('NIGHT');
    for (const [name, id] of [
      ['Low', 'LOW'],
      ['High', 'HIGH'],
    ] as const) {
      click(button('Graphics quality', bar()));
      click(button(name, bar()));
      expect(ui().quality).toBe(id);
    }
  });

  it('a menu closes with Escape, without dropping the selection', () => {
    act(() => ui().selectMachine('WVG-03'));
    click(button('Lighting', bar()));
    press('Escape', button('Night', bar()));
    expect(buttons(bar()).map(nameOf)).not.toContain('Night');
    expect(ui().machineId).toBe('WVG-03');
  });
});

describe('material flow', () => {
  const panel = () => host.querySelector<HTMLElement>('section[aria-label="Material flow"]');
  const pressed = (group: string) =>
    buttons(panel()!.querySelector(`[aria-label="${group}"]`)!)
      .filter((b) => b.getAttribute('aria-pressed') === 'true')
      .map(nameOf);

  beforeEach(() => click(button('Material flow', host.querySelector('[role=toolbar]')!)));

  it('is switched on and off', async () => {
    expect(ui().showFlow).toBe(true);
    const flow = panel()!.querySelector('[role=switch]')!;
    expect(flow.getAttribute('aria-checked')).toBe('true');
    click(flow);
    expect(ui().showFlow).toBe(false);
  });

  it('has three displays and the three products', () => {
    expect(buttons(panel()!.querySelector('[aria-label="Display"]')!).map(nameOf)).toEqual([
      'Overview',
      'Route',
      'Live',
    ]);
    expect(buttons(panel()!.querySelector('[aria-label="Product"]')!).map(nameOf)).toEqual([
      'All',
      'Coil',
      'Vislon',
      'Metal',
    ]);
  });

  it('a product shows its route; in the live display it filters', () => {
    click(button('Vislon', panel()!));
    expect(ui()).toMatchObject({ flowMode: 'route', route: 'vislon' });
    expect([pressed('Display'), pressed('Product')]).toEqual([['Route'], ['Vislon']]);
    click(button('All', panel()!));
    expect(ui()).toMatchObject({ flowMode: 'overview', route: null });
    click(button('Live', panel()!));
    click(button('Metal', panel()!));
    expect(ui().flowMode).toBe('live');
    expect(ui().flowFilter.product).toBe('metal');
    expect(pressed('Product')).toEqual(['Metal']);
  });

  it('explains its colours in tooltips rather than in text', () => {
    const colours = [...panel()!.querySelectorAll('[aria-label="Colours"] [role=img]')];
    expect(colours.length).toBeGreaterThan(3);
    for (const c of colours) {
      expect(nameOf(c)).not.toBe('');
      expect(c.parentElement!.querySelector('.tip')!.textContent).toBe(nameOf(c));
    }
    expect(panel()!.querySelector('p')).toBeNull();
  });
});

describe('logistics page', () => {
  it('shows totals, and no vehicle by itself', async () => {
    act(() => ui().setModule('logistics'));
    await waitFor(() => host.textContent!.includes('Traffic'));
    const text = host.querySelector('main')!.textContent!;
    for (const label of ['Active vehicles', 'Waiting', 'Blocked', 'Deliveries', 'Lift use'])
      expect(text).toContain(label);
    const { vehicles, logistics } = useLive.getState().live!.flow;
    expect(text).toContain(`${logistics.active}/ ${logistics.vehicles}`);
    for (const v of vehicles) expect(text).not.toContain(v.id);
  });
});

describe('simulation controls', () => {
  it('pause and change speed', async () => {
    click(button('Pause'));
    click(button('5×'));
    await settle();
    expect(sent).toEqual([
      { path: '/api/simulation', body: { action: 'pause' } },
      { path: '/api/simulation', body: { action: 'speed', speed: 5 } },
    ]);
  });

  it('a reset asks first', async () => {
    click(button('Reset simulation'));
    await settle();
    expect(sent).toEqual([]);
    click(button('Confirm reset'));
    await settle();
    expect(sent.map((s) => s.body.action)).toEqual(['reset']);
  });
});

describe('small screens', () => {
  it('the navigation moves below and the selection becomes a drawer', () => {
    act(() => ui().selectMachine('WVG-03'));
    expect(region('Main')!.parentElement!.className).toMatch(/flex-col-reverse.*md:flex-row/);
    expect(region('Selection')!.className).toContain('max-md:!w-full');
    expect(region('Selection')!.parentElement!.className).toMatch(/absolute.*bottom-.*md:contents/);
  });

  it('keeps saying what the 3D view is not', () => {
    expect(host.textContent).toContain('Conceptual 3D Simulation - Not an Actual Plant Layout');
  });
});

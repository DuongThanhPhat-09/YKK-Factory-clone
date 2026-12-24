// @vitest-environment jsdom
import { BUILDINGS, DISCLAIMER, DOORS, MACHINES, PEOPLE, type ServerMessage } from '@twin/shared';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Set before anything is imported: the stores read them as they load. */
const net = vi.hoisted(() => {
  const g = globalThis as unknown as Record<string, unknown>;
  const calls: string[] = [];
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
  // There is no server. Whoever asks for one is noted.
  g.WebSocket = class {
    constructor(url: string) {
      calls.push(url);
    }
    close() {}
  };
  g.fetch = (url: string) => {
    calls.push(String(url));
    return Promise.reject(new Error('There is no server'));
  };
  return { calls };
});
vi.mock('../src/scene/Scene', () => ({ default: () => <div data-testid="scene" /> }));

const { useLanguage } = await import('../src/i18n');
const { App } = await import('../src/show/App');
const { Runner } = await import('../src/sim/runner');
const { useLive } = await import('../src/store/live');
const { useUi } = await import('../src/store/ui');
const { useTour } = await import('../src/store/tour');
const { useAudio } = await import('../src/store/audio');

let runner: InstanceType<typeof Runner>;
/** The simulation, beside the page as in a worker, but run by hand. */
class FakeWorker {
  onmessage: ((e: { data: ServerMessage }) => void) | null = null;
  onerror: unknown = null;
  constructor() {
    runner = new Runner((data) => this.onmessage?.({ data }));
  }
  postMessage(o: Parameters<typeof runner.order>[0]) {
    runner.order(o);
  }
  terminate() {
    this.onmessage = null;
  }
}
vi.stubGlobal('Worker', FakeWorker);

let root: Root;
let host: HTMLElement;
const pristine = useUi.getState();
const ui = () => useUi.getState();
const live = () => useLive.getState().live!;
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));
const nameOf = (e: Element) => (e.getAttribute('aria-label') ?? e.textContent ?? '').trim();
const buttons = (within: ParentNode = host) => [...within.querySelectorAll('button')];
function button(name: string, within: ParentNode = host): HTMLButtonElement {
  const found = buttons(within).find((b) => nameOf(b) === name);
  if (!found) throw new Error(`No button "${name}". There are: ${buttons(within).map(nameOf).join(', ')}`);
  return found;
}
const region = (label: string) => {
  const found = host.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  if (!found) throw new Error(`No "${label}"`);
  return found;
};
const click = (e: Element) => act(() => e.dispatchEvent(new MouseEvent('click', { bubbles: true })));
async function waitFor(text: string): Promise<void> {
  for (let i = 0; !host.textContent?.includes(text); i++) {
    if (i > 200) throw new Error(`"${text}" is not shown: ${host.textContent?.slice(0, 300)}`);
    await settle();
  }
}
const open = async (page: string, text: string) => {
  click(button(page, region('Main')));
  await waitFor(text);
};

beforeEach(async () => {
  net.calls.length = 0;
  localStorage.clear();
  history.replaceState(null, '', '/');
  useLanguage.setState({ language: 'en' });
  useUi.setState(pristine, true);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() => root.render(<App />));
  act(() => runner.publish('snapshot'));
  await waitFor(DISCLAIMER);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('the visual simulation in the browser', () => {
  it('has five pages, and no server behind any of them', async () => {
    expect(buttons(region('Main')).map(nameOf)).toEqual([
      'Factory',
      'Processes',
      'Warehouse',
      'Today',
      'Settings',
    ]);
    await open('Processes', 'Conceptual route');
    await open('Warehouse', 'places taken');
    await open('Today', 'Zippers packed');
    await open('Settings', 'About');
    await open('Factory', DISCLAIMER);
    act(() => void runner.tick());
    expect(net.calls).toEqual([]);
  });

  it('pauses, goes on, changes its speed and starts again', () => {
    const bar = region('Simulation');
    click(button('Pause', bar));
    expect(live().running).toBe(false);
    click(button('Resume', bar));
    expect(live().running).toBe(true);
    click(button('5×', bar));
    expect(live().speed).toBe(5);
    act(() => void runner.tick());
    const t = live().t;
    click(button('Start again', bar));
    click(button('Start again', region('Simulation').querySelector('.pop')!));
    expect(live().t).toBeLessThan(t);
  });

  it('leads into every building and to each of its floors', () => {
    for (const b of BUILDINGS) {
      act(() => ui().overview());
      click(button(b.name, region('Location')));
      expect([ui().building, ui().entered]).toEqual([b.id, null]);
      expect(region('Selection').textContent).toContain(b.focus);
      click(button('Enter', region('Selection')));
      expect(ui().entered).toBe(b.id);
      for (const f of b.floors.length > 1 ? b.floors : []) {
        click(button(f.name, region('Location')));
        expect(ui().floorId).toBe(f.id);
      }
      click(button('Leave building', region('Location')));
      expect(ui().entered).toBeNull();
    }
  });

  it.each(MACHINES.map((m) => [m.id, m.name] as const))(
    '%s has a card without production figures',
    (id, name) => {
      act(() => ui().selectMachine(id));
      const card = region('Selection');
      expect(card.textContent).toContain(name);
      expect(card.textContent).not.toMatch(/OEE|alarm|maintenance|defect|undefined|NaN/i);
      if (MACHINES.find((m) => m.id === id)!.type !== 'asrs') {
        click(button('Process', card));
        expect(ui().machinePart).toBe('process');
        click(button('Close-up', card));
        expect(ui().closeUp).toBe(true);
      }
    },
  );

  it('every door has a card, and none of them a control that does nothing', () => {
    for (const d of DOORS) {
      act(() => ui().selectDoor(d.id));
      expect(region('Selection').textContent).toContain(d.name);
      expect(buttons(region('Selection')).map(nameOf)).toEqual(['Close']);
    }
  });

  it('goods say what they are and where they go', () => {
    const t = live().flow.transports[0]!;
    act(() => ui().selectBatch(t.batchId));
    expect(region('Selection').textContent).toMatch(/(From|At).+/);
    act(() => ui().selectBatch('BATCH-0'));
    expect(region('Selection').textContent).toContain('No longer on the floor');
  });

  it('shows each store as it is, with its trucks', async () => {
    await open('Warehouse', 'places taken');
    for (const w of live().warehouses) {
      click(button(`Factory ${w.id.slice(-1)}`, region('Warehouse')));
      expect(host.textContent).toContain(`${w.occupied} of ${w.total} places taken`);
      expect(host.textContent!.includes('dock')).toBe(w.id !== 'WH2');
    }
    click(button('Show in 3D'));
    expect([ui().module, ui().departmentId]).toEqual(['twin', 'WH3']);
  });

  it('a step of a process opens where it happens', async () => {
    await open('Processes', 'Conceptual route');
    const step = [...region('Steps').querySelectorAll('button')].find((b) =>
      b.textContent!.startsWith('Dyeing'),
    )!;
    click(step);
    expect(ui().machineId).toBe('DYE-01');
    await open('Processes', 'Conceptual route');
    click(button('Metal', region('Product')));
    click(button('Show route in 3D'));
    expect([ui().module, ui().route, ui().showFlow]).toEqual(['twin', 'metal', true]);
  });

  it('keeps the settings for graphics and light', async () => {
    await open('Settings', 'About');
    click(button('High', region('Graphics quality')));
    click(button('Night', region('Lighting')));
    expect([ui().quality, ui().lighting]).toEqual(['HIGH', 'NIGHT']);
    expect(localStorage.getItem('twin.quality')).toBe('HIGH');
  });

  it('says on the first screen that it has nothing to do with YKK', () => {
    expect(host.textContent).toContain('Independent demo, not affiliated with YKK');
  });

  it('counts what was made today, and leads to who made it', async () => {
    await open('Today', 'Zippers packed');
    const { live: state } = useLive.getState();
    const packed = MACHINES.filter((m) => m.stageId === 'pck-label').reduce(
      (n, m) => n + state!.machines[m.id]!.goodToday,
      0,
    );
    expect(packed).toBeGreaterThan(0);
    const figure = [...host.querySelectorAll('dt')].find((e) => e.textContent === 'Zippers packed')!;
    expect(figure.nextElementSibling!.textContent).toBe(Math.round(packed).toLocaleString('en-US'));
    expect(host.textContent).toContain('Invented figures');
    click(button('Weaving'));
    expect([ui().module, ui().departmentId]).toEqual(['twin', 'WVG']);
  });

  it('changes its language at once and remembers it', async () => {
    await open('Settings', 'About');
    click(button('Tiếng Việt'));
    expect(buttons(host.querySelector('nav')!).map(nameOf)).toEqual([
      'Nhà máy',
      'Quy trình',
      'Kho',
      'Hôm nay',
      'Cài đặt',
    ]);
    expect(document.documentElement.lang).toBe('vi');
    expect(localStorage.getItem('twin.language')).toBe('vi');
    click(button('English'));
    expect(nameOf(buttons(region('Main'))[0]!)).toBe('Factory');
  });

  it('says so, without getting in the way, while another graphics quality is made ready', async () => {
    expect(host.textContent).not.toContain('Preparing graphics');
    act(() => useUi.setState({ quality: 'HIGH', drawnQuality: 'MEDIUM' }));
    await waitFor('Preparing graphics…');
    const status = [...host.querySelectorAll('[role="status"]')].find((e) =>
      e.textContent?.includes('Preparing graphics'),
    )!;
    // Nothing to press and nothing in front of the picture: the scene stays usable.
    expect(status.querySelector('button')).toBeNull();
    expect(status.closest('.pointer-events-none')).not.toBeNull();
    act(() => useUi.setState({ drawnQuality: 'HIGH' }));
    for (let i = 0; host.textContent?.includes('Preparing graphics') && i < 100; i++) await settle();
    expect(host.textContent).not.toContain('Preparing graphics');
  });

  it('a worker has a card with a number, an activity and a department, and nothing personal', () => {
    for (const p of PEOPLE) {
      act(() => ui().selectPerson(p.id));
      const card = region('Selection');
      expect(card.textContent).toContain(`Worker ${p.id}`);
      expect([...card.querySelectorAll('dt')].map((x) => x.textContent)).toEqual(['Activity', 'Department']);
      expect(card.textContent).toContain('Fictional');
      expect(buttons(card).map(nameOf)).toEqual(['Close']);
    }
    // One selection at a time, and Escape puts it away.
    act(() => ui().selectDoor(DOORS[0]!.id));
    expect(ui().personId).toBeNull();
    act(() => ui().selectPerson('W-01'));
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(ui().personId).toBeNull();
  });

  it('the tour is started, paused, resumed and stopped from the toolbar', () => {
    const tour = () => useTour.getState().state;
    expect(host.querySelector('[aria-label="Factory tour"][role="group"]')).toBeNull();
    click(button('Factory tour', region('3D view')));
    expect(tour()).toBe('running');
    const bar = () => host.querySelector<HTMLElement>('[aria-label="Factory tour"][role="group"]')!;
    expect(bar().textContent).toContain('1/10 Factory overview');
    click(button('Pause tour', bar()));
    expect(tour()).toBe('paused');
    click(button('Resume tour', bar()));
    expect(tour()).toBe('running');
    act(() => useTour.setState({ stop: 4 }));
    expect(bar().textContent).toContain('5/10 Coil fasteners');
    click(button('Stop tour', bar()));
    expect(tour()).toBe('off');
    expect(bar()).toBeNull();
  });

  it('sound is off until it is switched on, and has a volume', async () => {
    const on = () => useAudio.getState().on;
    expect(on()).toBe(false);
    click(button('Sound', region('3D view')));
    const volume = () => host.querySelector<HTMLInputElement>('input[aria-label="Volume"]')!;
    expect(volume().disabled).toBe(true);
    click(host.querySelector('[role="switch"]')!);
    expect(on()).toBe(true);
    expect(volume().disabled).toBe(false);
    act(() => useAudio.getState().setOn(false));
    await open('Settings', 'About');
    for (const text of ['Factory sounds', 'Adjust when slow', 'Start tour'])
      expect(host.textContent).toContain(text);
    click(button('Start tour'));
    expect([ui().module, useTour.getState().state]).toEqual(['twin', 'running']);
    act(() => useTour.getState().end());
  });
});

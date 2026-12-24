// @vitest-environment jsdom
import { MACHINES, type MachineStatus, type ServerMessage } from '@twin/shared';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BUDGET,
  budgetFor,
  BUSY_MS,
  handed,
  IN_FLIGHT,
  inFlight,
  type Moment,
} from '../src/scene/coordinator';
import { interiorLight, setupFor } from '../src/scene/environment/presets';
import { compile, occasional, type Stagehand } from '../src/scene/floors/warm';
import { cylinder } from '../src/scene/kit';
import { advanceDrive, newDrive } from '../src/scene/machines/drive';
import { FLOOR_PATCH, MATERIALS, patch } from '../src/scene/materials/surfaces';
import { pausedNow, setMachinePaused, toggleMachine } from '../src/sim/control';
import { receive, useLive } from '../src/store/live';

const orders: unknown[] = [];
vi.mock('../src/sim/link', () => ({ order: (o: unknown) => void orders.push(o) }));
// The walls' textures are drawn on a canvas when the module loads; jsdom has none to draw on.
vi.hoisted(() => {
  const anything: object = new Proxy(() => anything, { get: () => anything, set: () => true });
  HTMLCanvasElement.prototype.getContext = (() => anything) as never;
});

const moment = (m: Partial<Moment> = {}): Moment => ({ phase: 'IDLE', quality: false, frameMs: 16, ...m });

describe('who may prepare between two pictures', () => {
  it('nobody while a floor is being shown, so that the move is smooth', () => {
    for (const asker of ['floor', 'quality'] as const)
      expect(budgetFor(asker, moment({ phase: 'TRANSITIONING' }))).toBe(0);
  });

  it('first the floor somebody waits for; a quality change waits for it', () => {
    expect(budgetFor('floor', moment({ phase: 'PREPARING' }))).toBe(BUDGET.floor);
    expect(budgetFor('quality', moment({ phase: 'PREPARING', quality: true }))).toBe(0);
  });

  it('then a quality change, a few milliseconds a picture, while floors in the background wait', () => {
    expect(budgetFor('quality', moment({ quality: true }))).toBe(BUDGET.quality);
    expect(budgetFor('floor', moment({ quality: true }))).toBe(0);
    expect(budgetFor('floor', moment())).toBe(BUDGET.background);
    expect(BUDGET.quality).toBeGreaterThanOrEqual(2);
    expect(BUDGET.quality).toBeLessThanOrEqual(4);
  });

  it('half as much when the pictures are already slow', () => {
    const slow = BUSY_MS + 10;
    expect(budgetFor('quality', moment({ quality: true, frameMs: slow }))).toBe(BUDGET.quality / 2);
    expect(budgetFor('floor', moment({ frameMs: slow }))).toBe(BUDGET.background / 2);
    // A floor somebody waits for is not held back.
    expect(budgetFor('floor', moment({ phase: 'PREPARING', frameMs: slow }))).toBe(BUDGET.floor);
  });
});

/** A renderer with shaders that the driver has or has not finished. */
function renderer(ready: boolean[]) {
  const programs = ready.map((r) => ({ isReady: () => r }));
  const info = { render: { frame: 1 }, programs };
  const gl = {
    info,
    shadowMap: { enabled: true },
    getRenderTarget: () => null,
    setRenderTarget: () => undefined,
    properties: { get: () => ({}) },
    compile: () => void programs.push({ isReady: () => false }),
  };
  return { gl: gl as unknown as THREE.WebGLRenderer, info, programs };
}

describe('shaders waiting for the driver', () => {
  it('are counted once a picture, and those handed over since are added', () => {
    const { gl, info, programs } = renderer([true, false, false]);
    expect(inFlight(gl)).toBe(2);
    programs.push({ isReady: () => false });
    // The same picture: not counted again, which would cost a look at every shader each time.
    expect(inFlight(gl)).toBe(2);
    handed(gl);
    expect(inFlight(gl)).toBe(3);
    info.render.frame++;
    expect(inFlight(gl)).toBe(3);
    programs.forEach((p) => (p.isReady = () => true));
    info.render.frame++;
    expect(inFlight(gl)).toBe(0);
  });

  it('are never more than a few: compiling waits a picture while the driver has its hands full', () => {
    const { gl, info } = renderer(Array.from({ length: IN_FLIGHT }, () => false));
    info.render.frame = 100;
    const s: Stagehand = {
      gl,
      scene: new THREE.Scene(),
      camera: new THREE.PerspectiveCamera(),
      effects: false,
    };
    const meshes = [new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial())];
    const work = compile(s, meshes);
    expect(work.next().value).toBe('wait');
    expect(work.next().value).toBe('wait');
    // The driver is done with them: the next picture, there is room.
    for (const p of info.programs as { isReady: () => boolean }[]) p.isReady = () => true;
    info.render.frame++;
    expect(work.next().value).toBeUndefined();
    expect(inFlight(gl)).toBe(1);
    expect(work.next().done).toBe(true);
  });

  it('without the queue, the caller has waited itself, and the whole list goes in one go', () => {
    const { gl, info } = renderer(Array.from({ length: IN_FLIGHT + 2 }, () => false));
    info.render.frame = 200;
    const s: Stagehand = {
      gl,
      scene: new THREE.Scene(),
      camera: new THREE.PerspectiveCamera(),
      effects: false,
    };
    const meshes = [1, 2, 3].map(
      () => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()),
    );
    const steps = [...compile(s, meshes, false)];
    expect(steps).not.toContain('wait');
    expect(steps).toHaveLength(3);
  });

  it('include those of things drawn only now and then, such as the outline of a building pointed at', async () => {
    await import('../src/scene/building/Exterior');
    const outline = [...occasional].find((o) => o instanceof THREE.LineSegments);
    expect(outline).toBeDefined();
    expect((outline!.material as THREE.Material).type).toBe('LineBasicMaterial');
  });
});

describe('a cylinder made from one kept shape', () => {
  it('is the same as one built afresh, faster', () => {
    for (const [r, h, seg, open] of [
      [0.04, 1.2, 8, false],
      [0.3, 2, 16, true],
      [1.5, 0.2, 24, false],
    ] as const) {
      const fresh = new THREE.CylinderGeometry(r, r, h, seg, 1, open);
      const kept = cylinder(r, h, seg, open);
      const a = fresh.getAttribute('position').array;
      const b = kept.getAttribute('position').array;
      expect(b.length).toBe(a.length);
      for (let i = 0; i < a.length; i++) expect(b[i]).toBeCloseTo(a[i]!, 5);
      expect(kept.getAttribute('uv').count).toBe(fresh.getAttribute('uv').count);
      expect(kept.index!.count).toBe(fresh.index!.count);
      // Its normals still point outwards and are of unit length, as a scaled shape's would not be on their own.
      const n = kept.getAttribute('normal');
      const m = fresh.getAttribute('normal');
      for (let i = 0; i < n.count; i++) {
        expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 4);
        expect(n.getX(i) * m.getX(i) + n.getY(i) * m.getY(i) + n.getZ(i) * m.getZ(i)).toBeGreaterThan(0.99);
      }
    }
  });

  it('never changes the kept shape', () => {
    const one = cylinder(0.1, 1, 8);
    cylinder(5, 9, 8).translate(3, 0, 0);
    const again = cylinder(0.1, 1, 8);
    expect([...again.getAttribute('position').array]).toEqual([...one.getAttribute('position').array]);
  });
});

/** Machines on one floor, all at work. */
function factory(statuses: Record<string, MachineStatus> = {}) {
  const machines: Record<string, { status: MachineStatus }> = {};
  for (const m of MACHINES) machines[m.id] = { status: statuses[m.id] ?? 'RUNNING' };
  useLive.setState({
    connection: 'open',
    source: 'browser',
    live: { running: true, speed: 1, machines, flow: { machines: {} } } as never,
  } as never);
  return machines;
}
const answer = (machines: Record<string, { status: MachineStatus }>, type: ServerMessage['type'] = 'tick') =>
  receive({ type, data: { ...useLive.getState().live!, machines, alarms: [], trend: [] } } as never);

describe('pausing a machine, as seen in the browser', () => {
  const [a, b] = MACHINES.filter((m) => m.stageId !== 'wh');
  let now = 1000;
  beforeEach(() => {
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    orders.length = 0;
  });
  afterEach(() => void vi.restoreAllMocks());

  it('shows paused at once, and stays so once the simulation agrees', () => {
    const machines = factory();
    expect(setMachinePaused(a!.id, true)).toBe(true);
    expect(pausedNow(a!.id)).toBe(true);
    machines[a!.id] = { status: 'PAUSED' };
    answer(machines);
    now += 1000;
    expect(pausedNow(a!.id)).toBe(true);
    expect(pausedNow(b!.id)).toBe(false);
  });

  it('after quick presses, shows the last one, not the answers to the earlier ones still on their way', () => {
    const machines = factory();
    for (let i = 0; i < 5; i++) {
      toggleMachine(a!.id);
      now += 40;
    }
    // Five presses: paused. The answers to each of them come in after the last: paused, running, paused...
    expect(orders).toHaveLength(5);
    expect(pausedNow(a!.id)).toBe(true);
    for (let i = 0; i < 5; i++) {
      machines[a!.id] = { status: i % 2 === 0 ? 'PAUSED' : 'RUNNING' };
      answer(machines);
      now += 10;
      expect(pausedNow(a!.id), `after answer ${i + 1}`).toBe(true);
    }
    now += 1000;
    expect(pausedNow(a!.id)).toBe(true);
  });

  it('does not ask twice for what is asked already', () => {
    factory();
    expect(setMachinePaused(a!.id, true)).toBe(true);
    expect(setMachinePaused(a!.id, true)).toBe(false);
    expect(orders).toHaveLength(1);
  });

  it('is forgotten when the simulation starts again: every machine is as it was at the start', () => {
    const machines = factory();
    setMachinePaused(a!.id, true);
    expect(pausedNow(a!.id)).toBe(true);
    answer(machines, 'snapshot');
    expect(pausedNow(a!.id)).toBe(false);
  });

  it('brakes the machine at once, with the button and the sound, before the simulation answers', () => {
    const machines = factory();
    useLive.setState((s) => ({
      live: { ...s.live!, flow: { machines: { [a!.id]: { state: 'PROCESSING', job: null } } } } as never,
    }));
    machines[a!.id] = { status: 'RUNNING' };
    const d = newDrive(0);
    for (let i = 0; i < 60; i++) advanceDrive(d, a!.id, 1 / 60);
    const pace = d.pace;
    setMachinePaused(a!.id, true);
    for (let i = 0; i < 30; i++) advanceDrive(d, a!.id, 1 / 60);
    expect(d.pace).toBeLessThan(pace * 0.05);
  });
});

describe('daylight by day, inside', () => {
  const compiled = (m: THREE.Material) => {
    const lib = THREE.ShaderLib.standard;
    const s = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, uniforms: {} };
    m.onBeforeCompile(s as never, undefined as never);
    return s.fragmentShader;
  };

  it('comes more from the windows and less from all round, so the middle of a deep floor is its dimmest part', () => {
    const inside = setupFor('DAY', true);
    expect(inside.hemi[2] + inside.sun[1]).toBeLessThan(0.55 + 1.45);
    expect(interiorLight(inside, true).windows).toBe(1);
    // Not at night, and not under the even inspection light.
    expect(interiorLight(setupFor('NIGHT', true), true).windows).toBe(0);
    expect(interiorLight(setupFor('INSPECTION', true), true).windows).toBe(0);
    expect(interiorLight(inside, false).windows).toBe(0);
  });

  it('falls on the floor near the windows only, on the storey shown, and reaches further from the shaded wall', () => {
    const floor = compiled(patch(MATERIALS.paint.clone() as THREE.MeshStandardMaterial, FLOOR_PATCH));
    expect(floor).toContain('smoothstep(2.5, 8., shaded)');
    expect(floor).toMatch(/float storey = 1\. - smoothstep\(\.3, 1\., abs\(w\.y - uLampsOn\.x\)\)/);
    expect(floor).toMatch(/\* storey \* uLampsOn\.z;/);
  });
});

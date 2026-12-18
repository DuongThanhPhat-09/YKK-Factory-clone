// @vitest-environment jsdom
import { MACHINES, type MachineStatus } from '@twin/shared';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Player, RUN_DOWN, SPIN } from '../src/audio/player';
import type { Source } from '../src/audio/mix';
import { fadeSet, prepareShells, settleShells } from '../src/scene/building/Exterior';
import {
  buildingColliders,
  floorColliders,
  follow,
  MARGIN,
  SERVICES_DEPTH,
  SERVICES_Y,
  WALL_DEPTH,
  type Arm,
} from '../src/scene/camera/collision';
import { floorY } from '../src/scene/camera/views';
import { rehearse, targetsOf, type Pipeline } from '../src/scene/effects/PostProcessing';
import type { Stagehand } from '../src/scene/floors/warm';
import { headDepth, headShade, holdCamera, LATCH, STROKE_S } from '../src/scene/machines/MachineControls';
import { FLOOR_PATCH, MATERIALS, patch } from '../src/scene/materials/surfaces';
import { figureGeometry, figureUsers, lookOf, newSkeleton, takeFigure } from '../src/scene/people/figure';
import { FINE_M } from '../src/scene/people/People';
import { aheadOfQuality, prepare } from '../src/scene/QualityStage';
import { pausedHere } from '../src/scene/SoundStage';
import { setMachinePaused } from '../src/sim/control';
import { useLive } from '../src/store/live';
import { useStage } from '../src/store/stage';

vi.mock('../src/sim/link', () => ({ order: () => undefined }));
// The walls' textures are drawn on a canvas when the module loads; jsdom has none to draw on.
vi.hoisted(() => {
  const anything: object = new Proxy(() => anything, { get: () => anything, set: () => true });
  HTMLCanvasElement.prototype.getContext = (() => anything) as never;
});

describe('the stop button', () => {
  it('goes in under the finger, stays a little in while the machine is paused, and is let out again', () => {
    expect(headDepth(false, false)).toBe(0);
    expect(headDepth(true, false)).toBe(LATCH);
    expect(headDepth(false, true)).toBe(1);
    expect(headDepth(true, true)).toBe(1);
    expect(LATCH).toBeGreaterThan(0.3);
    expect(LATCH).toBeLessThan(1);
    // A click is too quick to see: the stroke lasts long enough for a few pictures.
    expect(STROKE_S).toBeGreaterThanOrEqual(0.08);
    expect(STROKE_S).toBeLessThan(0.3);
  });

  it('lights up under the pointer and darkens while pressed, without changing its size', () => {
    expect(headShade(false, false)).toBe(1);
    expect(headShade(true, false)).toBeGreaterThan(1);
    expect(headShade(true, true)).toBeLessThan(1);
    expect(headShade(false, true)).toBe(headShade(true, true));
  });

  it('keeps the camera still while it is held, until the pointer is let go anywhere', () => {
    const controls = { enabled: true };
    holdCamera(controls);
    expect(controls.enabled).toBe(false);
    window.dispatchEvent(new Event('pointermove'));
    expect(controls.enabled).toBe(false);
    window.dispatchEvent(new Event('pointerup'));
    expect(controls.enabled).toBe(true);
    // Once: a later release does nothing more, and a cancelled press lets go too.
    holdCamera(controls);
    window.dispatchEvent(new Event('pointercancel'));
    expect(controls.enabled).toBe(true);
    // Controls switched off by someone else are left to them.
    const off = { enabled: false };
    holdCamera(off);
    window.dispatchEvent(new Event('pointerup'));
    expect(off.enabled).toBe(false);
    expect(() => holdCamera(null)).not.toThrow();
  });
});

/** As much of the sound of a browser as the player uses, with when each sound was told to stop and how fast it ran. */
function fakeAudio() {
  const stops: number[] = [];
  const param = () => {
    let now = 0;
    const p = {
      /** Every value it was set to or told to go to, in order. */
      history: [] as number[],
      get value() {
        return now;
      },
      set value(v: number) {
        now = v;
        p.history.push(v);
      },
      setTargetAtTime(v: number) {
        p.value = v;
      },
    };
    return p;
  };
  const node = (more: object = {}) => ({
    connect: (to: unknown) => to,
    disconnect: () => undefined,
    gain: param(),
    positionX: param(),
    positionY: param(),
    positionZ: param(),
    ...more,
  });
  const sources: { playbackRate: ReturnType<typeof param> }[] = [];
  const ctx = {
    currentTime: 10,
    destination: {},
    listener: {
      positionX: param(),
      positionY: param(),
      positionZ: param(),
      forwardX: param(),
      forwardY: param(),
      forwardZ: param(),
    },
    createGain: () => node(),
    createPanner: () => node({ panningModel: '', rolloffFactor: 1 }),
    createDynamicsCompressor: () => node({ threshold: param(), ratio: param() }),
    createBuffer: (_: number, length: number, rate: number) => ({
      duration: length / rate,
      copyToChannel: () => undefined,
    }),
    createBufferSource: () => {
      const rate = param();
      const s = node({ buffer: null, loop: false, playbackRate: rate, onended: null as null | (() => void) });
      sources.push({ playbackRate: rate });
      return Object.assign(s, {
        start: () => undefined,
        stop: (at: number) => {
          stops.push(at);
          (s as unknown as { onended: () => void }).onended();
        },
      });
    },
    resume: async () => undefined,
    suspend: async () => undefined,
    close: async () => undefined,
  };
  return { ctx: ctx as unknown as AudioContext, stops, sources };
}

describe('the sound of a machine that is paused', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const ear = { x: 0, y: 2, z: 0 };
  const look = { x: 0, y: 0, z: -1 };
  const loom: Source = { id: 'WVG-01', sound: 'loom', x: 3, y: 1, z: 0, gain: 0.8 };
  const press: Source = { id: 'P', sound: 'press', x: -3, y: 1, z: 0, gain: 0.8 };

  it('runs down, lower and softer, rather than stopping, and comes back up when it starts again', () => {
    const { ctx, stops, sources } = fakeAudio();
    const p = new Player(() => ctx);
    p.set(0.6, true);
    p.update({ sources: [loom, press], ear, look, inside: 1 });
    expect(p.heard.sort()).toEqual(['P', 'WVG-01']);
    // Paused: it is no longer heard, and slows to SPIN of its pace over RUN_DOWN before it stops. The other goes on.
    p.update({ sources: [press], stopped: new Set(['WVG-01']), ear, look, inside: 1 });
    expect(p.heard).toEqual(['P']);
    const slowed = sources.filter((x) => x.playbackRate.history.length > 1);
    expect(slowed).toHaveLength(1);
    const rate = slowed[0]!.playbackRate;
    const pace = rate.history[0]!;
    expect(pace).toBeGreaterThan(0.9);
    expect(rate.value).toBeCloseTo(pace * SPIN);
    expect(stops).toEqual([10 + RUN_DOWN]);
    // Resumed: it starts from that low pace and comes back up to its own.
    p.update({ sources: [loom, press], ear, look, inside: 1 });
    const again = sources.at(-1)!.playbackRate.history;
    expect(again.at(-2)).toBeCloseTo(pace * SPIN);
    expect(again.at(-1)).toBeCloseTo(pace);
    // Only once: heard again later, after it went out of hearing, it starts at its pace.
    p.update({ sources: [press], ear, look, inside: 1 });
    expect(stops.at(-1)).toBeLessThan(10 + RUN_DOWN);
    p.update({ sources: [loom, press], ear, look, inside: 1 });
    expect(sources.at(-1)!.playbackRate.history).toEqual([pace]);
  });
});

describe('which machines run down', () => {
  it('are those on the floor shown that are paused, as soon as the button is pressed', () => {
    const floor = 'F1-1';
    const here = MACHINES.filter((m) => m.floorId === floor && m.stageId !== 'wh');
    const there = MACHINES.find((m) => m.floorId !== floor && m.stageId !== 'wh')!;
    const statuses: Record<string, { status: MachineStatus }> = {};
    for (const m of [...here, there]) statuses[m.id] = { status: 'RUNNING' };
    useLive.setState({
      connection: 'open',
      source: 'browser',
      live: { running: true, speed: 1, machines: statuses, flow: { machines: {} } } as never,
    } as never);
    useStage.setState({ shown: floor } as never);
    expect(pausedHere().size).toBe(0);
    setMachinePaused(here[0]!.id, true);
    setMachinePaused(there.id, true);
    // At once, before the simulation has answered; and only here.
    expect([...pausedHere()]).toEqual([here[0]!.id]);
    useStage.setState({ shown: null } as never);
    expect(pausedHere().size).toBe(0);
  });
});

/** A renderer that records instead of drawing. */
function fakeRenderer() {
  const did: string[] = [];
  let target: unknown = 'screen';
  const gl = {
    toneMapping: THREE.ACESFilmicToneMapping as THREE.ToneMapping,
    autoClear: false,
    render: (scene: { name: string }) => void did.push(`draw ${scene.name}`),
    compile: (scene: { name: string }) =>
      void did.push(`compile ${scene.name} tone ${gl.toneMapping} clear ${gl.autoClear}`),
    getRenderTarget: () => target,
    setRenderTarget: (t: unknown) => void (target = t),
    getSize: (v: THREE.Vector2) => v.set(800, 600),
  };
  return { gl, did, target: () => target };
}

describe('getting the effects of HIGH ready', () => {
  const pass = (name: string) => Object.assign(new THREE.Scene(), { name });
  const pipeline = (gl: { render: (s: THREE.Scene, c: THREE.Camera) => void }) => {
    const scene = pass('scene');
    const camera = new THREE.PerspectiveCamera();
    const passes = [scene, pass('ao'), pass('ao blur'), pass('bloom'), pass('smaa'), pass('final')];
    return {
      scene,
      camera,
      composer: {
        setSize: () => undefined,
        render: () => passes.forEach((s) => gl.render(s, camera)),
      },
      dispose: () => undefined,
    } as unknown as Pipeline;
  };

  it('has every pass compiled, not drawn, the scene left out, as the picture will be drawn', () => {
    const { gl, did, target } = fakeRenderer();
    const draws = rehearse(gl as unknown as THREE.WebGLRenderer, pipeline(gl));
    expect(draws).toBe(5);
    expect(did).toEqual(
      ['ao', 'ao blur', 'bloom', 'smaa', 'final'].map(
        (n) => `compile ${n} tone ${THREE.NoToneMapping} clear true`,
      ),
    );
    // The renderer as it was.
    expect(gl.toneMapping).toBe(THREE.ACESFilmicToneMapping);
    expect(gl.autoClear).toBe(false);
    expect(target()).toBe('screen');
    expect(gl.render.name).toBe('render');
  });

  it('then draws them a few at a time', () => {
    const { gl, did } = fakeRenderer();
    rehearse(gl as unknown as THREE.WebGLRenderer, pipeline(gl), { from: 2, to: 4 });
    expect(did.filter((d) => d.startsWith('draw'))).toEqual(['draw bloom', 'draw smaa']);
    expect(did.filter((d) => d.startsWith('compile'))).toHaveLength(3);
  });

  it('finds the render targets of the passes, and none of the scene', () => {
    const a = new THREE.WebGLRenderTarget(4, 4);
    const b = new THREE.WebGLRenderTarget(4, 4);
    const mesh = new THREE.Mesh();
    mesh.userData.t = new THREE.WebGLRenderTarget(4, 4);
    const passes = { passes: [{ buffer: a, blur: { target: b, again: a } }, { mesh }], screen: a };
    expect(new Set(targetsOf(passes))).toEqual(new Set([a, b]));
  });

  it('puts together the walls and roofs of every building for the quality to come, once', () => {
    const compiled: string[] = [];
    const gl = {
      shadowMap: { enabled: true },
      toneMapping: THREE.NoToneMapping as THREE.ToneMapping,
      getRenderTarget: () => null,
      setRenderTarget: () => undefined,
      compile: (m: THREE.Mesh) => void compiled.push([m.material].flat()[0]!.type),
      info: { programs: [] },
      properties: { get: () => ({}) },
    };
    const s: Stagehand = {
      gl: gl as unknown as THREE.WebGLRenderer,
      scene: new THREE.Scene(),
      camera: new THREE.PerspectiveCamera(),
      effects: true,
    };
    let steps = 0;
    for (const _ of prepareShells(s, 'HIGH')) steps++;
    expect(steps).toBeGreaterThan(10);
    expect(compiled.length).toBeGreaterThan(5);
    // The sign over each building's door is a material of its own, compiled with the rest.
    expect(compiled).toContain('MeshBasicMaterial');
    // Ready already: nothing to do the second time.
    compiled.length = 0;
    for (const _ of prepareShells(s, 'HIGH'));
    expect(compiled).toEqual([]);
    // Once the quality is chosen, nothing is kept that is not drawn (here no building is): it is made again when asked.
    settleShells('HIGH');
    for (const _ of prepareShells(s, 'HIGH'));
    expect(compiled.length).toBeGreaterThan(5);
    compiled.length = 0;
    settleShells('MEDIUM');
    for (const _ of prepareShells(s, 'HIGH'));
    expect(compiled.length).toBeGreaterThan(5);
    settleShells('LOW');
  });

  it('keeps how visible a wall is, also when it is faded through a holder of its own, as the keeper does', () => {
    const material = new THREE.MeshBasicMaterial();
    const set = fadeSet([], [material]);
    const holder = { setOpacity: set.setOpacity, opacity: () => 0.3 };
    holder.setOpacity(0.5);
    expect(typeof holder.opacity).toBe('function');
    expect(holder.opacity()).toBe(0.3);
    expect(set.opacity).toBe(0.5);
    expect(material.opacity).toBe(0.5);
    expect(material.transparent).toBe(true);
  });

  it('prepares what depends on the quality only when the quality changes', () => {
    const asked: string[] = [];
    aheadOfQuality.set('test', {
      *prepare(_, q) {
        asked.push(`prepare ${q}`);
        yield;
      },
      settle: () => undefined,
    });
    const shells = aheadOfQuality.get('shells')!;
    aheadOfQuality.delete('shells');
    try {
      const gl = {
        shadowMap: { enabled: true },
        getRenderTarget: () => null,
        setRenderTarget: () => undefined,
        compile: () => undefined,
        info: { programs: [] },
      };
      const s = { gl, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), effects: false };
      for (const _ of prepare(s as unknown as Stagehand, new THREE.Group(), null));
      expect(asked).toEqual([]);
      for (const _ of prepare(s as unknown as Stagehand, new THREE.Group(), null, 'HIGH'));
      expect(asked).toEqual(['prepare HIGH']);
    } finally {
      aheadOfQuality.delete('test');
      aheadOfQuality.set('shells', shells);
    }
  });
});

describe('daylight inside', () => {
  const compiled = (m: THREE.Material) => {
    const lib = THREE.ShaderLib.standard;
    const s = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, uniforms: {} };
    m.onBeforeCompile(s as never, undefined as never);
    return s.fragmentShader;
  };

  it('lights machines and walls a little from the windows, warmer on the sunny side', () => {
    const f = compiled(patch(MATERIALS.paint.clone() as THREE.MeshStandardMaterial, { key: 'v46-fill' }));
    expect(f).toContain('vec3 windowFill(vec3 w)');
    expect(f).toContain('lampPool(vWorld) * (1. + windowFill(vWorld))');
    // Only by day, inside: it goes with the windows' own switch.
    expect(f).toMatch(/windowFill[\s\S]*uLampsOn\.z/);
  });

  it('leaves out the floor, which has its own patches of sun, and what is not lit', () => {
    const floor = compiled(patch(MATERIALS.paint.clone() as THREE.MeshStandardMaterial, FLOOR_PATCH));
    expect(floor).not.toContain('windowFill');
    expect(floor).toContain('vec3 windowLight(vec3 w)');
    // The patches show the bars of the windows, and slant with the sun.
    expect(floor).toMatch(/float bars = /);
    expect(floor).toContain('sun *= .45 + .55 * bars');
    const unlit = compiled(patch(new THREE.MeshBasicMaterial(), { key: 'v46-unlit', unlit: true }));
    expect(unlit).not.toContain('windowFill(vWorld)');
  });
});

describe('the finer worker, close by on HIGH', () => {
  it('is shared by everybody near, and its users are counted', () => {
    const [near0, far0, fine0] = figureUsers();
    const a = figureGeometry(lookOf(2), true, true);
    const b = figureGeometry(lookOf(7), true, true);
    expect(a.getAttribute('position')).toBe(b.getAttribute('position'));
    takeFigure(a);
    expect(figureUsers()).toEqual([near0, far0, fine0 + 1]);
    expect(newSkeleton().bones).toHaveLength(17);
    expect(Math.max(...a.getAttribute('skinIndex').array)).toBeLessThan(17);
  });

  it('is used only within a few metres', () => {
    expect(FINE_M).toBeGreaterThan(4);
    expect(FINE_M).toBeLessThan(15);
  });
});

describe('the camera along the walls', () => {
  const y = floorY('F2', 'F2-1');
  const walls = floorColliders('F2-1', {}).filter((c) => c.kind === 'wall');

  it('comes as close to the columns and cabinets as to a machine, and stays clear of the services above', () => {
    const low = walls.filter((c) => c.max[1] <= y + SERVICES_Y + 1e-6);
    const high = walls.filter((c) => c.min[1] >= y + SERVICES_Y - 1e-6);
    expect(low).toHaveLength(4);
    expect(high).toHaveLength(4);
    // Columns stand out 0.62 m, cabinets 0.73 m; cable trays 1.27 m.
    expect(WALL_DEPTH).toBeGreaterThanOrEqual(0.75);
    expect(WALL_DEPTH).toBeLessThan(1.1);
    expect(SERVICES_DEPTH).toBeGreaterThanOrEqual(1.27);
    expect(buildingColliders(null).every((c) => c.kind === 'building')).toBe(true);
  });

  it('backing away from a point near the wall, stops at the wall, lower than under the services', () => {
    const north = walls.find((c) => c.max[2] < 0 && c.max[1] <= y + SERVICES_Y + 1e-6)!;
    const upper = walls.find((c) => c.max[2] < 0 && c.min[1] >= y + SERVICES_Y - 1e-6)!;
    const back = (height: number) => {
      // Close in front of the wall, as after a moment there; then the wheel asks for 20 m.
      const target = [0, y + height, north.max[2] + 4] as const;
      const arm: Arm = { shown: 2, free: true, target: [...target], dir: [0, 0, -1] };
      return follow(arm, target, [0, 0, -1], 20, [...walls], 1 / 60);
    };
    expect(back(1.5)).toBeCloseTo(4 - MARGIN, 5);
    expect(back(5)).toBeCloseTo(4 - (upper.max[2] - north.max[2]) - MARGIN, 5);
  });
});

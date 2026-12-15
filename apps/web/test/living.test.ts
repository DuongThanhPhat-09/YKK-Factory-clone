// @vitest-environment jsdom
import { MACHINES, type ServerMessage } from '@twin/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { carry, GONE_M, pick, type Source, VOICES } from '../src/audio/mix';
import { Player } from '../src/audio/player';
import { LOUDNESS, PEAK, SOUND_OF, SOUNDS, synth } from '../src/audio/synth';
import { playback } from '../src/scene/flow/FlowGoods';
import { Adaptive, LEVELS, nearer, shadowEvery } from '../src/scene/quality';
import { soundsNow } from '../src/scene/SoundStage';
import { LOOP_MS, Runner, SPEEDS } from '../src/sim/runner';
import { DEFAULT_VOLUME, useAudio } from '../src/store/audio';
import { receive, useLive } from '../src/store/live';
import { advance, arrive, begin, request } from '../src/store/stage';
import { useUi } from '../src/store/ui';

describe('graphics that adjust themselves', () => {
  /** Draws for a time at a number of pictures a second. */
  const draw = (a: Adaptive, seconds: number, fps: number) => {
    const levels: number[] = [];
    for (let i = 0; i < seconds * fps; i++) if (a.feed(1 / fps)) levels.push(a.level);
    return levels;
  };

  it('a slow picture, or a few, change nothing', () => {
    const a = new Adaptive();
    draw(a, 10, 60);
    a.feed(0.2);
    a.feed(1.5);
    draw(a, 3, 15);
    draw(a, 10, 60);
    expect(a.level).toBe(0);
  });

  it('lasting slowness leaves out a little more each time, down to a limit', () => {
    const a = new Adaptive();
    expect(draw(a, 9, 20)).toEqual([1]);
    expect(draw(a, 60, 20)).toEqual([2, 3]);
    expect(a.level).toBe(LEVELS);
  });

  it('comes back when there is time to spare, and tries less often if that does not last', () => {
    const a = new Adaptive();
    draw(a, 9, 20);
    const back = (max: number) => {
      for (let s = 1; s <= max; s++) if (draw(a, 1, 60).length > 0) return s;
      return Infinity;
    };
    const first = back(60);
    expect(first).toBeGreaterThan(8);
    expect(first).toBeLessThan(20);
    draw(a, 9, 20);
    expect(a.level).toBe(1);
    expect(back(120)).toBeGreaterThan(first * 1.6);
  });

  it('a screen that draws 30 times a second is not slow, and reset starts afresh', () => {
    const a = new Adaptive();
    draw(a, 60, 30);
    expect(a.level).toBe(0);
    draw(a, 30, 12);
    expect(a.level).toBeGreaterThan(0);
    a.reset();
    expect(a.level).toBe(0);
  });

  it('every level costs less than the one before', () => {
    for (let l = 1; l <= LEVELS; l++) {
      expect(shadowEvery(l)).toBeGreaterThanOrEqual(shadowEvery(l - 1));
      expect(nearer(l)).toBeGreaterThanOrEqual(nearer(l - 1));
    }
  });

  it('can be switched off, and the choice is kept', () => {
    expect(useUi.getState().adaptive).toBe(true);
    useUi.getState().setAdaptive(false);
    expect(localStorage.getItem('twin.adaptive')).toBe('off');
    useUi.getState().setAdaptive(true);
  });
});

describe('sounds', () => {
  it('are all calculated, of equal strength, without clicks where they begin again', () => {
    for (const id of SOUNDS) {
      const s = synth(id, 8000);
      expect(s.length).toBeGreaterThan(8000 * 3);
      const rms = Math.sqrt(s.reduce((a, v) => a + v * v, 0) / s.length);
      const top = s.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
      expect(rms, id).toBeLessThanOrEqual(LOUDNESS + 1e-6);
      expect(rms, id).toBeGreaterThan(LOUDNESS * 0.5);
      expect(top, id).toBeLessThanOrEqual(PEAK + 1e-6);
      // The step over the seam is like any other step.
      let step = 0;
      for (let i = 1; i < s.length; i++) step = Math.max(step, Math.abs(s[i]! - s[i - 1]!));
      expect(Math.abs(s[0]! - s.at(-1)!), id).toBeLessThanOrEqual(step);
    }
    expect(synth('loom', 8000)).toEqual(synth('loom', 8000));
    for (const m of MACHINES) expect(SOUNDS).toContain(SOUND_OF[m.type]);
  });

  it('fade with distance, down to nothing', () => {
    expect(carry(0)).toBe(1);
    for (let d = 0; d < 80; d++) expect(carry(d + 1)).toBeLessThanOrEqual(carry(d));
    expect(carry(GONE_M)).toBe(0);
  });

  it('the nearest few are heard, not all of one kind, and they do not keep changing', () => {
    const ear = { x: 0, y: 2, z: 0 };
    const at = (id: string, sound: Source['sound'], x: number): Source => ({
      id,
      sound,
      x,
      y: 1,
      z: 0,
      gain: 0.6,
    });
    const looms = Array.from({ length: 6 }, (_, i) => at(`L${i}`, 'loom', 8 + i * 3));
    expect(pick(looms, ear, new Set()).map((s) => s.id)).toEqual(['L0', 'L1']);
    const all = SOUNDS.flatMap((s, i) => [at(`${s}1`, s, 5 + i), at(`${s}2`, s, 6 + i)]);
    expect(pick(all, ear, new Set())).toHaveLength(VOICES);
    expect(pick([at('far', 'press', 200)], ear, new Set())).toEqual([]);
    // L2 is a little further off than L1, but is heard already.
    const close = [at('A', 'loom', 10), at('B', 'loom', 11), at('C', 'loom', 12)];
    expect(pick(close, ear, new Set(['C'])).map((s) => s.id)).toContain('C');
  });
});

/** As much of the sound of a browser as the player uses, with a record of what it was told. */
function fakeAudio() {
  const told = { resume: 0, suspend: 0, close: 0, started: 0, stopped: 0 };
  const param = () => ({
    value: 0,
    setTargetAtTime(v: number) {
      this.value = v;
    },
  });
  const node = (more: object = {}) => {
    const n = {
      connect: (to: unknown) => to,
      disconnect: () => undefined,
      gain: param(),
      positionX: param(),
      positionY: param(),
      positionZ: param(),
      ...more,
    };
    return n;
  };
  const gains: ReturnType<typeof node>[] = [];
  const ctx = {
    currentTime: 1,
    destination: {},
    listener: {
      positionX: param(),
      positionY: param(),
      positionZ: param(),
      forwardX: param(),
      forwardY: param(),
      forwardZ: param(),
    },
    createGain: () => {
      const g = node();
      gains.push(g);
      return g;
    },
    createPanner: () => node({ panningModel: '', rolloffFactor: 1 }),
    createDynamicsCompressor: () => node({ threshold: param(), ratio: param() }),
    createBuffer: (_: number, length: number, rate: number) => ({
      duration: length / rate,
      copyToChannel: () => undefined,
    }),
    createBufferSource: () => {
      const s = node({
        buffer: null,
        loop: false,
        playbackRate: param(),
        onended: null as null | (() => void),
      });
      return Object.assign(s, {
        start: () => void told.started++,
        stop: () => {
          told.stopped++;
          (s as unknown as { onended: () => void }).onended();
        },
      });
    },
    resume: async () => void told.resume++,
    suspend: async () => void told.suspend++,
    close: async () => void told.close++,
  };
  return { ctx: ctx as unknown as AudioContext, told, master: () => gains[0]!.gain.value };
}

describe('the player', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const ear = { x: 0, y: 2, z: 0 };
  const look = { x: 0, y: 0, z: -1 };
  const press: Source = { id: 'P', sound: 'press', x: 4, y: 1, z: 0, gain: 0.8 };

  it('follows the volume, and is silent and at rest while paused', () => {
    const { ctx, told, master } = fakeAudio();
    const p = new Player(() => ctx);
    expect(master()).toBe(0);
    p.set(0.5, true);
    const half = master();
    p.set(1, true);
    expect(master()).toBeGreaterThan(half * 2);
    expect(told.resume).toBeGreaterThan(0);
    p.set(1, false);
    expect(master()).toBe(0);
    expect(told.suspend).toBe(0);
    vi.advanceTimersByTime(3000);
    expect(told.suspend).toBe(1);
    p.set(1, true);
    expect(master()).toBeGreaterThan(half);
    // On again before it went to rest: it does not go to rest after all.
    p.set(0, true);
    p.set(0.4, true);
    vi.advanceTimersByTime(3000);
    expect(told.suspend).toBe(1);
    p.close();
    expect(told.close).toBe(1);
  });

  it('gives its few voices to what is near, and takes them back', () => {
    const { ctx, told } = fakeAudio();
    const p = new Player(() => ctx);
    p.update({ sources: [press], ear, look, inside: 1 });
    expect(p.heard).toEqual([]);
    p.set(0.5, true);
    p.update({ sources: [press], ear, look, inside: 1 });
    expect(p.heard).toEqual(['P']);
    const before = told.started;
    p.update({ sources: [{ ...press, x: 5 }], ear, look, inside: 1 });
    expect(told.started).toBe(before);
    p.update({ sources: [], ear, look, inside: 0 });
    expect(p.heard).toEqual([]);
    expect(told.stopped).toBe(1);
    const many = SOUNDS.map((sound, i) => ({ ...press, id: sound, sound, x: i }));
    p.update({ sources: many, ear, look, inside: 1 });
    expect(p.heard).toHaveLength(VOICES);
  });

  it('is off until somebody asks for sound, and keeps the volume', () => {
    expect(useAudio.getState()).toMatchObject({ on: false, volume: DEFAULT_VOLUME });
    useAudio.getState().setVolume(7);
    expect(useAudio.getState().volume).toBe(1);
    useAudio.getState().setVolume(0.3);
    expect(localStorage.getItem('twin.volume')).toBe('0.3');
    useAudio.getState().setOn(true);
    expect(useAudio.getState().on).toBe(true);
    useAudio.setState({ on: false });
  });
});

describe('what is heard in the factory', () => {
  /** As the camera does once it has got there: what is heard is what is seen. */
  const arriveAt = (floorId: string | null) => {
    const { ticket } = advance((s) => request(s, floorId));
    advance((s) => begin(s, ticket));
    advance((s) => arrive(s, ticket));
  };

  it('only what is at work on the open floor, and from outside only the roofs, the yard and its traffic', () => {
    const runner = new Runner((m: ServerMessage) => {
      receive(m);
      playback.receive(m.data.flow, 0);
      playback.tick(0, LOOP_MS / 1000, true);
    });
    const driven = new Map<string, number>();
    useUi.getState().enter('F2', 'F2-2');
    arriveAt('F2-2');
    const heard = new Set<string>();
    for (let i = 0; i < 60; i++) {
      runner.tick();
      for (const s of soundsNow(driven)) {
        heard.add(s.id);
        const m = MACHINES.find((x) => x.id === s.id);
        if (!m) continue;
        expect(m.floorId).toBe('F2-2');
        expect(useLive.getState().live!.flow.machines[m.id]!.state).toBe('PROCESSING');
      }
    }
    expect([...heard].some((id) => id.startsWith('WVG'))).toBe(true);
    expect([...heard].some((id) => id.startsWith('CART-F2-2'))).toBe(true);
    useUi.getState().overview();
    arriveAt(null);
    for (const s of soundsNow(driven)) expect(MACHINES.some((m) => m.id === s.id)).toBe(false);
    expect(soundsNow(driven).filter((s) => s.id.startsWith('roof'))).toHaveLength(3);
  });
});

describe('speeds', () => {
  it('two and five times as fast are two and five times as many steps of the same length', () => {
    const times: number[] = [];
    for (const speed of SPEEDS) {
      let t = 0;
      const runner = new Runner((m) => {
        t = m.data.t;
      });
      runner.order({ action: 'speed', speed });
      const from = t;
      for (let i = 0; i < 4; i++) runner.tick();
      times.push(t - from);
    }
    expect(times[1]! / times[0]!).toBeCloseTo(2, 6);
    expect(times[2]! / times[0]!).toBeCloseTo(5, 6);
  });
});

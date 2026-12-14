import type { MachineType } from '@twin/shared';

/**
 * Every sound of the factory, calculated here. Nothing is downloaded. Each is a loop of a few seconds whose end runs
 * into its beginning, quiet and dull on purpose: machines heard from across a hall, not from beside them.
 */
export type SoundId =
  | 'air'
  | 'outdoors'
  | 'press'
  | 'loom'
  | 'pump'
  | 'blower'
  | 'motor'
  | 'conveyor'
  | 'vehicle'
  | 'crane'
  | 'door'
  | 'truck';

/** What a machine of each kind sounds like. */
export const SOUND_OF: Record<MachineType, SoundId> = {
  materialPrep: 'motor',
  formingPress: 'press',
  surfaceLine: 'pump',
  rotaryAssembly: 'motor',
  inspection: 'conveyor',
  sorter: 'conveyor',
  yarnCreel: 'motor',
  loom: 'loom',
  tapeCollector: 'motor',
  dyeing: 'pump',
  dryer: 'blower',
  coilFormer: 'motor',
  chainAssembly: 'motor',
  pelletFeeder: 'blower',
  molding: 'press',
  metalElement: 'press',
  finishing: 'motor',
  packer: 'conveyor',
  labeler: 'conveyor',
  asrs: 'crane',
};

/** The same numbers every time, so that a sound never depends on chance. */
function noise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
}

const TAU = Math.PI * 2;

interface Layer {
  /** Steady tones: frequency, strength. Moved to the nearest one that fits the loop. */
  hum?: readonly (readonly [hz: number, gain: number])[];
  /** Noise between two frequencies, and its strength. */
  hiss?: readonly (readonly [low: number, high: number, gain: number])[];
  /** How far the strength swells and how often in the loop. */
  swell?: readonly [depth: number, times: number];
  /** Blows: when (share of the loop), how long they ring, pitch, strength, and how much of it is noise. */
  hits?: readonly (readonly [at: number, ring: number, hz: number, gain: number, rough: number])[];
}

const beats = (n: number, hit: readonly [ring: number, hz: number, gain: number, rough: number]) =>
  Array.from({ length: n }, (_, i) => {
    // Not every blow falls quite alike.
    const [ring, hz, gain, rough] = hit;
    const off = Math.sin(i * 12.9898) * 0.5;
    return [
      (i + 0.5 + off * 0.12) / n,
      ring,
      hz * (1 + off * 0.06),
      gain * (0.85 + off * 0.3),
      rough,
    ] as const;
  });

const RECIPES: Record<SoundId, { seconds: number; layer: Layer }> = {
  air: {
    seconds: 7,
    layer: {
      hiss: [[60, 420, 1]],
      hum: [
        [50, 0.1],
        [100, 0.05],
      ],
      swell: [0.12, 2],
    },
  },
  outdoors: { seconds: 8, layer: { hiss: [[90, 700, 0.8]], swell: [0.35, 3] } },
  press: {
    seconds: 6,
    layer: {
      hum: [
        [48, 0.14],
        [96, 0.07],
      ],
      hiss: [[200, 900, 0.1]],
      hits: [...beats(5, [0.16, 62, 0.9, 0.12]), ...beats(5, [0.05, 310, 0.12, 0.7])],
    },
  },
  loom: {
    seconds: 5,
    layer: { hum: [[82, 0.12]], hiss: [[300, 1400, 0.1]], hits: beats(26, [0.035, 420, 0.34, 0.6]) },
  },
  pump: {
    seconds: 6,
    layer: {
      hum: [
        [58, 0.3],
        [116, 0.14],
        [174, 0.05],
      ],
      hiss: [[150, 800, 0.3]],
      swell: [0.25, 5],
    },
  },
  blower: {
    seconds: 5,
    layer: {
      hum: [
        [118, 0.12],
        [236, 0.05],
      ],
      hiss: [[180, 1300, 0.6]],
      swell: [0.08, 3],
    },
  },
  motor: {
    seconds: 6,
    layer: {
      hum: [
        [104, 0.22],
        [208, 0.13],
        [312, 0.05],
      ],
      hiss: [[400, 1600, 0.08]],
      swell: [0.18, 9],
      hits: beats(11, [0.03, 520, 0.14, 0.5]),
    },
  },
  conveyor: {
    seconds: 6,
    layer: { hum: [[74, 0.14]], hiss: [[200, 1100, 0.18]], hits: beats(17, [0.04, 240, 0.16, 0.5]) },
  },
  vehicle: {
    seconds: 4,
    layer: {
      hum: [
        [142, 0.2],
        [284, 0.12],
        [426, 0.04],
      ],
      hiss: [[250, 900, 0.12]],
    },
  },
  crane: {
    seconds: 5,
    layer: {
      hum: [
        [92, 0.22],
        [184, 0.16],
        [368, 0.06],
      ],
      hiss: [[200, 1000, 0.16]],
      swell: [0.15, 4],
    },
  },
  door: {
    seconds: 4,
    layer: {
      hum: [
        [128, 0.2],
        [256, 0.1],
      ],
      hiss: [[250, 1200, 0.15]],
      hits: beats(18, [0.03, 340, 0.22, 0.6]),
    },
  },
  truck: {
    seconds: 5,
    layer: {
      hum: [
        [36, 0.5],
        [72, 0.28],
        [108, 0.12],
      ],
      hiss: [[80, 400, 0.2]],
      swell: [0.2, 24],
    },
  },
};
export const SOUNDS = Object.keys(RECIPES) as SoundId[];

/** Strength all loops have on average (root mean square), and the most any sample may reach. */
export const LOUDNESS = 0.1;
export const PEAK = 0.7;

/** One loop, as samples between -1 and 1. */
export function synth(id: SoundId, rate: number): Float32Array<ArrayBuffer> {
  const { seconds, layer } = RECIPES[id];
  const n = Math.round(seconds * rate);
  const out = new Float32Array(n);
  const rnd = noise(SOUNDS.indexOf(id) * 7919 + 17);
  for (const [hz, gain] of layer.hum ?? []) {
    const turns = Math.round(hz * seconds);
    const phase = rnd() * Math.PI;
    for (let i = 0; i < n; i++) out[i]! += Math.sin((TAU * turns * i) / n + phase) * gain;
  }
  for (const [low, high, gain] of layer.hiss ?? []) {
    const raw = Float32Array.from({ length: n }, rnd);
    // Run twice round, so that the filters have settled where the loop begins again.
    const a = 1 - Math.exp((-TAU * high) / rate);
    const b = 1 - Math.exp((-TAU * low) / rate);
    let [x, y, z] = [0, 0, 0];
    for (let i = 0; i < 2 * n; i++) {
      x += (raw[i % n]! - x) * a;
      y += (x - y) * a;
      z += (y - z) * b;
      if (i >= n) out[i - n]! += (y - z) * gain * 3;
    }
  }
  if (layer.swell) {
    const [depth, times] = layer.swell;
    for (let i = 0; i < n; i++) out[i]! *= 1 - depth * (0.5 + 0.5 * Math.cos((TAU * times * i) / n));
  }
  for (const [at, ring, hz, gain, rough] of layer.hits ?? []) {
    const from = Math.round(at * n);
    const long = Math.round(ring * 7 * rate);
    let dull = 0;
    for (let i = 0; i < long; i++) {
      const t = i / rate;
      dull += (rnd() - dull) * 0.25;
      // A blow starts within two milliseconds rather than at once, which would click.
      const env = Math.min(1, t / 0.002) * Math.exp(-t / ring);
      const v = Math.sin(TAU * hz * t) * (1 - rough) + dull * rough * 1.6;
      out[(from + i) % n]! += v * env * gain;
    }
  }
  let [sum, mean, top] = [0, 0, 0];
  for (const v of out) mean += v / n;
  for (let i = 0; i < n; i++) {
    out[i]! -= mean;
    sum += out[i]! ** 2;
    top = Math.max(top, Math.abs(out[i]!));
  }
  const k = Math.min(LOUDNESS / Math.sqrt(sum / n), PEAK / top);
  for (let i = 0; i < n; i++) out[i]! *= k;
  return out;
}

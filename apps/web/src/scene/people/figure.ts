import * as THREE from 'three';
import { solidKind } from '../materials/surfaces';
import { BODY, type BoneName, BONES, restOf } from './pose';

/**
 * The figure of a worker, built here: no files are loaded. One skinned geometry of about two thousand triangles, or a
 * third of that from afar, with plain work clothes, a high-visibility vest, a helmet, safety glasses, gloves and shoes.
 * It shows nobody in particular, and no real uniform.
 */
export interface Look {
  skin: string;
  hair: string;
  shirt: string;
  trousers: string;
  vest: string;
  helmet: string;
}
const SKIN = ['#c98f67', '#b87c55', '#d8a57f', '#a96f4b'];
const HAIR = ['#1a1512', '#241a14', '#2c2420'];
const SHIRT = ['#46566a', '#525a63', '#3f5a5f'];
const TROUSERS = ['#46515f', '#4d535b', '#3f5160'];
const VEST = ['#e2641c', '#c9d424'];
const HELMET = ['#e9ecef', '#e6b422', '#3d82c4', '#e9ecef'];
export const lookOf = (i: number): Look => ({
  skin: SKIN[(i * 3) % SKIN.length]!,
  hair: HAIR[i % HAIR.length]!,
  shirt: SHIRT[(i * 2) % SHIRT.length]!,
  trousers: TROUSERS[(i + 1) % TROUSERS.length]!,
  vest: VEST[i % VEST.length]!,
  helmet: HELMET[(i * 5) % HELMET.length]!,
});

type Weights = [BoneName, number][];
type Material = 'fabric' | 'paint' | 'dark';
/** A cross-section, and what goes on from it to the next one. */
interface Ring {
  /** Middle. */
  at: [number, number, number];
  /** Half the size along x (or y, for what lies down) and along z. */
  r: [number, number];
  color: string;
  bones: Weights;
  material?: Material;
}

const INDEX = Object.fromEntries(BONES.map((n, i) => [n, i])) as Record<BoneName, number>;
const REFLECTIVE = '#d9dde0';
const GLOVE = '#3b4048';
const SHOE = '#22262b';
const SOLE = '#4a3a2a';

class Skin {
  private readonly data = {
    position: [] as number[],
    normal: [] as number[],
    color: [] as number[],
    aKind: [] as number[],
    skinIndex: [] as number[],
    skinWeight: [] as number[],
  };
  private readonly index: number[] = [];
  private readonly tint = new THREE.Color();

  constructor(private readonly segments: number) {}

  private vertex(p: readonly number[], n: readonly number[], ring: Ring): number {
    const d = this.data;
    const i = d.aKind.length;
    d.position.push(...p);
    const len = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
    d.normal.push(n[0]! / len, n[1]! / len, n[2]! / len);
    this.tint.set(ring.color);
    d.color.push(this.tint.r, this.tint.g, this.tint.b);
    d.aKind.push(solidKind(ring.material ?? 'fabric'));
    const [a, b] = [ring.bones[0]!, ring.bones[1]];
    d.skinIndex.push(INDEX[a[0]], b ? INDEX[b[0]] : 0, 0, 0);
    d.skinWeight.push(a[1], b?.[1] ?? 0, 0, 0);
    return i;
  }

  /**
   * A skin over cross-sections from the top down, or from back to front if `lying`. From `a0` to `a1` around it:
   * 0 is ahead (or up, if lying), a quarter turn is to the right. `floor` keeps it from going below that height.
   */
  loft(
    rings: readonly Ring[],
    { lying = false, a0 = 0, a1 = 2 * Math.PI, floor = -1, caps = true } = {},
  ): this {
    const n = Math.max(3, Math.round((this.segments * (a1 - a0)) / (2 * Math.PI)));
    const along = lying ? 0 : 1;
    const point = (ring: Ring, a: number): number[] => {
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const [x, y, z] = ring.at;
      return lying
        ? [x, Math.max(floor, y + c * ring.r[0]), z + s * ring.r[1]]
        : [x + c * ring.r[0], y, z + s * ring.r[1]];
    };
    const slope = (i: number) => {
      const [p, q] = [rings[Math.max(0, i - 1)]!, rings[Math.min(rings.length - 1, i + 1)]!];
      const d = q.at[along]! - p.at[along]!;
      const grows = (q.r[0] + q.r[1] - p.r[0] - p.r[1]) / 2;
      return Math.abs(d) < 1e-5 ? Math.sign(-grows) * 4 : clampSlope(-grows / d);
    };
    const normal = (i: number, a: number): number[] => {
      const [rx, rz] = rings[i]!.r;
      const [u, w] = [Math.cos(a) / Math.max(1e-3, rx), Math.sin(a) / Math.max(1e-3, rz)];
      const len = Math.hypot(u, w) || 1;
      const k = slope(i);
      return lying ? [k, u / len, w / len] : [u / len, k, w / len];
    };
    const down = rings.at(-1)!.at[along]! < rings[0]!.at[along]!;
    for (let i = 0; i + 1 < rings.length; i++) {
      const [p, q] = [rings[i]!, rings[i + 1]!];
      // The colour, and what it is made of, change from one stretch to the next.
      const like = (ring: Ring): Ring => ({ ...ring, color: p.color, material: p.material });
      const first = this.data.aKind.length;
      for (let k = 0; k <= n; k++) {
        const a = a0 + ((a1 - a0) * k) / n;
        this.vertex(point(p, a), normal(i, a), like(p));
        this.vertex(point(q, a), normal(i + 1, a), like(q));
      }
      for (let k = 0; k < n; k++) {
        const v = first + 2 * k;
        // Seen from outside, whichever way it goes.
        if (down !== lying) this.index.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
        else this.index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
    }
    if (caps)
      for (const [ring, sign] of [
        [rings[0]!, -1],
        [rings.at(-1)!, 1],
      ] as const) {
        if (ring.r[0] < 0.004) continue;
        const out = sign * (down ? -1 : 1);
        const facing = lying ? [out, 0, 0] : [0, out, 0];
        const last =
          ring === rings[0]
            ? ring
            : { ...ring, color: rings.at(-2)!.color, material: rings.at(-2)!.material };
        const mid = this.vertex([ring.at[0], Math.max(floor, ring.at[1]), ring.at[2]], facing, last);
        const first = this.data.aKind.length;
        for (let k = 0; k <= n; k++) this.vertex(point(ring, a0 + ((a1 - a0) * k) / n), facing, last);
        for (let k = 0; k < n; k++) {
          const flip = lying ? out > 0 : out < 0;
          if (flip) this.index.push(mid, first + k, first + k + 1);
          else this.index.push(mid, first + k + 1, first + k);
        }
      }
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const d = this.data;
    const set = (name: string, list: number[], size: number) =>
      g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    set('position', d.position, 3);
    set('normal', d.normal, 3);
    set('color', d.color, 3);
    set('aKind', d.aKind, 1);
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(d.skinIndex, 4));
    set('skinWeight', d.skinWeight, 4);
    g.setIndex(this.index);
    // Round everything it can do, so that nothing is worked out from the bones.
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.35);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-0.9, 0, -0.7), new THREE.Vector3(0.9, 1.9, 0.7));
    return g;
  }
}
const clampSlope = (k: number) => Math.max(-3, Math.min(3, k));

/** The whole figure, standing upright. `near` is the one seen from close by. */
export function figureGeometry(look: Look, near: boolean): THREE.BufferGeometry {
  const s = new Skin(near ? 14 : 7);
  const { waist, shoulder, upperArm, foreArm, pelvis, thigh, shin, hipZ, shoulderZ } = BODY;

  // Torso: hips in trousers, then the shirt.
  const body = (y: number, x: number, rx: number, rz: number, color: string, k: number): Ring => ({
    at: [x, y, 0],
    r: [rx, rz],
    color,
    bones:
      k <= 0
        ? [['pelvis', 1]]
        : k >= 1
          ? [['chest', 1]]
          : [
              ['chest', k],
              ['pelvis', 1 - k],
            ],
  });
  s.loft([
    body(1.475, -0.005, 0.052, 0.062, look.shirt, 1),
    body(1.452, -0.008, 0.074, 0.115, look.shirt, 1),
    body(1.42, -0.008, 0.094, 0.162, look.shirt, 1),
    body(1.36, -0.002, 0.112, 0.178, look.shirt, 1),
    body(1.24, 0.004, 0.118, 0.166, look.shirt, 1),
    body(1.12, 0.004, 0.11, 0.15, look.shirt, 0.75),
    body(1.03, 0.004, 0.107, 0.148, SHOE, 0.3),
    body(1.0, 0.004, 0.11, 0.151, look.trousers, 0.12),
    body(0.93, -0.004, 0.116, 0.162, look.trousers, 0),
    body(0.86, -0.004, 0.1, 0.15, look.trousers, 0),
    body(0.83, -0.002, 0.06, 0.1, look.trousers, 0),
  ]);
  // Vest, a little looser than the shirt, with two reflective bands.
  const vest = (y: number, rx: number, rz: number, color: string, k = 1) => body(y, 0.002, rx, rz, color, k);
  s.loft(
    [
      vest(1.446, 0.088, 0.128, look.vest),
      vest(1.415, 0.107, 0.16, look.vest),
      vest(1.35, 0.126, 0.172, look.vest),
      vest(1.275, 0.132, 0.176, REFLECTIVE),
      vest(1.23, 0.133, 0.177, look.vest),
      vest(1.14, 0.13, 0.172, REFLECTIVE, 0.8),
      vest(1.095, 0.129, 0.171, look.vest, 0.65),
      vest(1.0, 0.132, 0.176, look.vest, 0.15),
      vest(0.965, 0.133, 0.178, look.vest, 0),
    ],
    { caps: false },
  );

  // Neck, head, and what is on it.
  const head = (
    y: number,
    x: number,
    rx: number,
    rz: number,
    color: string,
    material: Material = 'fabric',
  ): Ring => ({
    at: [x, y, 0],
    r: [rx, rz],
    color,
    bones: [['head', 1]],
    material,
  });
  s.loft(
    [
      { ...head(1.56, 0.0, 0.054, 0.052, look.skin) },
      {
        ...head(1.5, -0.003, 0.054, 0.054, look.skin),
        bones: [
          ['head', 0.5],
          ['chest', 0.5],
        ],
      },
      { ...head(1.44, -0.008, 0.06, 0.062, look.skin), bones: [['chest', 1]] },
    ],
    { caps: false },
  );
  s.loft([
    head(1.752, 0.004, 0.03, 0.026, look.hair),
    head(1.735, 0.004, 0.068, 0.056, look.hair),
    head(1.7, 0.006, 0.094, 0.076, look.hair),
    head(1.672, 0.009, 0.099, 0.08, look.skin),
    head(1.625, 0.012, 0.1, 0.08, look.skin),
    head(1.58, 0.016, 0.093, 0.074, look.skin),
    head(1.545, 0.022, 0.079, 0.062, look.skin),
    head(1.515, 0.03, 0.056, 0.044, look.skin),
    head(1.502, 0.034, 0.026, 0.022, look.skin),
  ]);
  // Hair at the back and the sides.
  s.loft(
    [
      head(1.7, 0.0, 0.103, 0.086, look.hair),
      head(1.64, 0.0, 0.105, 0.086, look.hair),
      head(1.585, 0.002, 0.092, 0.077, look.hair),
    ],
    { a0: 1.75, a1: 2 * Math.PI - 1.75, caps: false },
  );
  // Helmet: shell, rim and peak.
  const shell = (y: number, rx: number, rz: number, x = -0.002) => head(y, x, rx, rz, look.helmet, 'paint');
  s.loft([
    shell(1.828, 0.022, 0.018),
    shell(1.82, 0.066, 0.056),
    shell(1.795, 0.102, 0.088),
    shell(1.75, 0.126, 0.108),
    shell(1.697, 0.135, 0.116),
    shell(1.688, 0.146, 0.126),
    shell(1.678, 0.144, 0.124),
  ]);
  s.loft(
    [shell(1.694, 0.128, 0.1, 0.045), shell(1.682, 0.132, 0.1, 0.05), shell(1.676, 0.126, 0.096, 0.046)],
    {
      a0: -1.1,
      a1: 1.1,
    },
  );
  if (near) {
    // Safety glasses, nose and ears.
    const glasses = (y: number, k: number): Ring => ({
      ...head(y, 0.012, 0.106 * k, 0.086 * k, '#6f8494', 'paint'),
    });
    s.loft([glasses(1.66, 1), glasses(1.64, 1.02), glasses(1.618, 1)], { a0: -1.15, a1: 1.15, caps: false });
    s.loft([
      { ...head(1.625, 0.104, 0.008, 0.009, look.skin) },
      { ...head(1.597, 0.112, 0.017, 0.015, look.skin) },
      { ...head(1.586, 0.106, 0.012, 0.012, look.skin) },
    ]);
    for (const z of [-1, 1])
      s.loft([
        { ...head(1.648, 0.0, 0.015, 0.008, look.skin), at: [-0.004, 1.648, z * 0.084] },
        { ...head(1.625, 0.0, 0.02, 0.011, look.skin), at: [-0.002, 1.625, z * 0.087] },
        { ...head(1.596, 0.0, 0.01, 0.008, look.skin), at: [0.002, 1.596, z * 0.081] },
      ]);
  }

  for (const side of [-1, 1] as const) {
    const of = (n: string) => (n + (side < 0 ? 'L' : 'R')) as BoneName;
    const z = side * shoulderZ;
    const elbow = shoulder - upperArm;
    const wrist = elbow - foreArm;
    const ring = (
      y: number,
      rx: number,
      rz: number,
      color: string,
      bones: Weights,
      dx = 0,
      dz = 0,
    ): Ring => ({
      at: [dx, y, z + side * dz],
      r: [rx, rz],
      color,
      bones,
    });
    const upper: Weights = [[of('upperArm'), 1]];
    const fore: Weights = [[of('foreArm'), 1]];
    const hand: Weights = [[of('hand'), 1]];
    const both = (k: number): Weights => [
      [of('upperArm'), 1 - k],
      [of('foreArm'), k],
    ];
    s.loft([
      ring(
        shoulder + 0.044,
        0.026,
        0.028,
        look.shirt,
        [
          ['chest', 0.6],
          [of('upperArm'), 0.4],
        ],
        0,
        -0.02,
      ),
      ring(
        shoulder + 0.026,
        0.052,
        0.05,
        look.shirt,
        [
          ['chest', 0.4],
          [of('upperArm'), 0.6],
        ],
        0,
        -0.008,
      ),
      ring(shoulder - 0.02, 0.06, 0.055, look.shirt, [
        ['chest', 0.15],
        [of('upperArm'), 0.85],
      ]),
      ring(shoulder - 0.09, 0.055, 0.052, look.shirt, upper),
      ring(shoulder - 0.2, 0.048, 0.046, look.shirt, upper),
      ring(elbow + 0.03, 0.045, 0.043, look.shirt, both(0.25)),
      ring(elbow, 0.045, 0.043, look.shirt, both(0.5)),
      ring(elbow - 0.03, 0.044, 0.042, look.shirt, both(0.75)),
      ring(elbow - 0.11, 0.042, 0.04, look.shirt, fore),
      ring(wrist + 0.035, 0.035, 0.033, look.shirt, fore),
      ring(wrist + 0.03, 0.039, 0.034, GLOVE, fore),
      ring(wrist + 0.005, 0.036, 0.03, GLOVE, [
        [of('foreArm'), 0.4],
        [of('hand'), 0.6],
      ]),
      ring(wrist - 0.04, 0.044, 0.021, GLOVE, hand, 0.003),
      ring(wrist - 0.085, 0.045, 0.019, GLOVE, hand, 0.004),
      ring(wrist - 0.13, 0.039, 0.016, GLOVE, hand, 0.004, -0.006),
      ring(wrist - 0.162, 0.03, 0.012, GLOVE, hand, 0.004, -0.014),
      ring(wrist - 0.175, 0.012, 0.006, GLOVE, hand, 0.003, -0.018),
    ]);
    if (near)
      s.loft([
        ring(wrist - 0.025, 0.014, 0.013, GLOVE, hand, 0.036, -0.006),
        ring(wrist - 0.06, 0.015, 0.013, GLOVE, hand, 0.052, -0.014),
        ring(wrist - 0.095, 0.012, 0.011, GLOVE, hand, 0.058, -0.02),
        ring(wrist - 0.105, 0.004, 0.004, GLOVE, hand, 0.058, -0.021),
      ]);

    // Legs: the trousers fall over the shoes.
    const zl = side * hipZ;
    const knee = pelvis - thigh;
    const ankle = knee - shin;
    const leg = (y: number, rx: number, rz: number, color: string, bones: Weights, dx = 0, dz = 0): Ring => ({
      at: [dx, y, zl + side * dz],
      r: [rx, rz],
      color,
      bones,
    });
    const up: Weights = [[of('thigh'), 1]];
    const low: Weights = [[of('shin'), 1]];
    const bent = (k: number): Weights => [
      [of('thigh'), 1 - k],
      [of('shin'), k],
    ];
    s.loft([
      leg(
        pelvis + 0.02,
        0.1,
        0.076,
        look.trousers,
        [
          ['pelvis', 0.7],
          [of('thigh'), 0.3],
        ],
        -0.006,
      ),
      leg(
        pelvis - 0.06,
        0.097,
        0.082,
        look.trousers,
        [
          ['pelvis', 0.3],
          [of('thigh'), 0.7],
        ],
        -0.003,
      ),
      leg(pelvis - 0.16, 0.087, 0.077, look.trousers, up),
      leg(knee + 0.1, 0.071, 0.065, look.trousers, up, 0.004),
      leg(knee + 0.035, 0.065, 0.06, look.trousers, bent(0.25), 0.007),
      leg(knee, 0.064, 0.059, look.trousers, bent(0.5), 0.008),
      leg(knee - 0.035, 0.062, 0.058, look.trousers, bent(0.75), 0.005),
      leg(knee - 0.13, 0.063, 0.057, look.trousers, low, -0.008),
      leg(knee - 0.17, 0.062, 0.056, REFLECTIVE, low, -0.008),
      leg(knee - 0.21, 0.061, 0.055, look.trousers, low, -0.007),
      leg(ankle + 0.06, 0.056, 0.052, look.trousers, low, -0.002),
      leg(
        ankle - 0.02,
        0.06,
        0.054,
        look.trousers,
        [
          [of('shin'), 0.8],
          [of('foot'), 0.2],
        ],
        0.003,
      ),
    ]);
    const shoe = (x: number, y: number, ry: number, rz: number, color: string): Ring => ({
      at: [x, y, zl + side * 0.004],
      r: [ry, rz],
      color,
      bones: [[of('foot'), 1]],
      material: 'dark',
    });
    s.loft(
      [
        shoe(-0.082, 0.04, 0.016, 0.02, SHOE),
        shoe(-0.072, 0.046, 0.04, 0.037, SHOE),
        shoe(-0.035, 0.056, 0.062, 0.044, SHOE),
        shoe(0.03, 0.056, 0.062, 0.044, SHOE),
        shoe(0.08, 0.042, 0.05, 0.047, SHOE),
        shoe(0.135, 0.032, 0.042, 0.05, SHOE),
        shoe(0.18, 0.028, 0.036, 0.044, SHOE),
        shoe(0.204, 0.024, 0.02, 0.024, SHOE),
      ],
      { lying: true, floor: 0.012 },
    );
    s.loft(
      [
        shoe(-0.084, 0.008, 0.008, 0.034, SOLE),
        shoe(0.02, 0.008, 0.008, 0.043, SOLE),
        shoe(0.14, 0.008, 0.008, 0.052, SOLE),
        shoe(0.206, 0.008, 0.008, 0.028, SOLE),
      ],
      {
        lying: true,
        floor: 0,
      },
    );
  }
  void waist;
  return s.build();
}

/** Bones for one figure, all of them directly in its space: the pose says where each of them is. */
export function newSkeleton(): { bones: THREE.Bone[]; skeleton: THREE.Skeleton } {
  const bones = BONES.map((name) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(...restOf(name));
    b.updateMatrixWorld(true);
    return b;
  });
  return { bones, skeleton: new THREE.Skeleton(bones) };
}

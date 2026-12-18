import * as THREE from 'three';
import { kinds } from '../materials/compact';
import { solidKind } from '../materials/surfaces';
import { BODY, type BoneName, BONES, restOf } from './rig';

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
type Material = 'fabric' | 'plastic' | 'dark' | 'rubber' | 'skin';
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
    g.setAttribute('aKind', kinds(d.aKind));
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

/*
 * Every worker has the same shape, and only colours differ: the places, directions, bone weights and triangles of a
 * figure are kept once, near and far, for as long as the page is open (half a megabyte), and each worker's geometry
 * has only its colours of its own. A geometry handed out here is taken into use with `takeFigure` and let go of with
 * `releaseFigure`, never straight with `dispose`, which would take the shared data off the graphics card under the
 * other workers.
 */
const SHARED = ['position', 'normal', 'aKind', 'skinIndex', 'skinWeight'] as const;
interface Shape {
  attributes: Record<(typeof SHARED)[number], THREE.BufferAttribute>;
  index: THREE.BufferAttribute;
  users: number;
}
/** How finely a figure is made: from afar, close by, and closer still on HIGH (see People, FINE_M). */
export type Detail = 'far' | 'near' | 'fine';
const shapes = new Map<Detail, Shape>();
const shapeOf = new WeakMap<THREE.BufferGeometry, Shape>();

const sameArray = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

function shareShape(g: THREE.BufferGeometry, detail: Detail): THREE.BufferGeometry {
  let shape = shapes.get(detail);
  if (!shape) {
    const attributes = Object.fromEntries(SHARED.map((n) => [n, g.attributes[n]])) as Shape['attributes'];
    shapes.set(detail, (shape = { attributes, index: g.index!, users: 0 }));
  } else if (
    !sameArray(shape.index.array, g.index!.array) ||
    !SHARED.every((n) => sameArray(shape!.attributes[n].array, g.attributes[n]!.array))
  )
    return g; // a shape of its own: nothing shared, and disposed as usual
  attach(g, shape);
  shapeOf.set(g, shape);
  return g;
}
function attach(g: THREE.BufferGeometry, shape: Shape) {
  for (const n of SHARED) g.setAttribute(n, shape.attributes[n]);
  g.setIndex(shape.index);
}

/** A figure's geometry is drawn from now on. Again after `releaseFigure` too, as React may do. */
export function takeFigure(g: THREE.BufferGeometry): void {
  const shape = shapeOf.get(g);
  if (!shape) return;
  if (!g.index) attach(g, shape);
  shape.users++;
}

/** Done with a figure's geometry: its own colours go, and the shared shape stays for the next one. */
export function releaseFigure(g: THREE.BufferGeometry): void {
  const shape = shapeOf.get(g);
  if (shape && g.index) {
    shape.users--;
    for (const n of SHARED) g.deleteAttribute(n);
    g.setIndex(null);
  }
  g.dispose();
}

/** How many figures draw the shared shapes, near, far and fine: for tests. */
export const figureUsers = (): [number, number, number] => [
  shapes.get('near')?.users ?? 0,
  shapes.get('far')?.users ?? 0,
  shapes.get('fine')?.users ?? 0,
];

/** Sides of every round part of the finest figure. */
export const FINE_SEGMENTS = 32;

/**
 * The whole figure, standing upright. `near` is the one seen from close by. `fine` is a finer one still, on the same
 * bones, for the few workers close to the camera on HIGH: rounder arms, shoulders, head and helmet. Each of the three
 * shapes is kept once and shared by every worker.
 */
export function figureGeometry(look: Look, near: boolean, fine = false): THREE.BufferGeometry {
  const s = new Skin(fine ? FINE_SEGMENTS : near ? 17 : 7);
  const { shoulder, upperArm, foreArm, pelvis, thigh, shin, hipZ, shoulderZ } = BODY;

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
    body(1.486, -0.012, 0.05, 0.058, look.shirt, 1),
    body(1.468, -0.014, 0.062, 0.086, look.shirt, 1),
    body(1.443, -0.014, 0.076, 0.12, look.shirt, 1),
    body(1.405, -0.01, 0.094, 0.13, look.shirt, 1),
    body(1.34, 0.0, 0.108, 0.144, look.shirt, 1),
    body(1.25, 0.005, 0.113, 0.163, look.shirt, 1),
    body(1.16, 0.004, 0.105, 0.148, look.shirt, 0.85),
    body(1.08, 0.004, 0.1, 0.14, look.shirt, 0.5),
    body(1.03, 0.003, 0.103, 0.143, SHOE, 0.3),
    body(1.0, 0.002, 0.107, 0.148, look.trousers, 0.12),
    body(0.95, -0.008, 0.117, 0.16, look.trousers, 0),
    body(0.89, -0.014, 0.117, 0.164, look.trousers, 0),
    body(0.85, -0.008, 0.095, 0.145, look.trousers, 0),
    body(0.82, -0.004, 0.055, 0.09, look.trousers, 0),
  ]);
  // The collar of the shirt, standing a little off the neck, seen close by.
  if (near)
    s.loft(
      [
        body(1.512, -0.01, 0.058, 0.062, look.shirt, 1),
        body(1.49, -0.012, 0.064, 0.078, look.shirt, 1),
        body(1.472, -0.013, 0.07, 0.094, look.shirt, 1),
      ],
      { caps: false },
    );
  // Vest, a little looser than the shirt, with two reflective bands.
  const vest = (y: number, x: number, rx: number, rz: number, color: string, k = 1) =>
    body(y, x, rx, rz, color, k);
  s.loft(
    [
      vest(1.468, -0.014, 0.074, 0.1, look.vest),
      vest(1.442, -0.012, 0.09, 0.122, look.vest),
      vest(1.4, -0.006, 0.108, 0.137, look.vest),
      vest(1.335, 0.002, 0.123, 0.15, look.vest),
      vest(1.275, 0.004, 0.127, 0.165, REFLECTIVE),
      vest(1.232, 0.004, 0.126, 0.167, look.vest),
      vest(1.145, 0.004, 0.121, 0.161, REFLECTIVE, 0.78),
      vest(1.1, 0.004, 0.12, 0.16, look.vest, 0.6),
      vest(1.03, 0.002, 0.123, 0.166, look.vest, 0.25),
      vest(0.96, -0.004, 0.13, 0.176, look.vest, 0),
    ],
    { caps: false },
  );
  // Collar of the work shirt, standing a little off the neck.
  s.loft(
    [
      body(1.505, -0.008, 0.06, 0.066, look.shirt, 1),
      body(1.485, -0.01, 0.068, 0.078, look.shirt, 1),
      body(1.468, -0.012, 0.07, 0.09, look.shirt, 1),
    ],
    { a0: 0.55, a1: 2 * Math.PI - 0.55, caps: false },
  );
  if (near) {
    // Where it closes in front, and reflective braces over the shoulders.
    const strip = (z: number, half: number, color: string) => {
      // On the surface of the vest, wherever it is that far from the middle.
      const on = ([y, x, rx, rz, k]: readonly [number, number, number, number, number]): Ring => ({
        ...body(y, 0, 0, 0, color, k),
        at: [x + rx * Math.sqrt(1 - (z / rz) ** 2) - 0.0035, y, z],
        r: [0.0075, half],
      });
      s.loft(
        (
          [
            [1.43, -0.01, 0.095, 0.126, 1],
            [1.4, -0.006, 0.108, 0.137, 1],
            [1.335, 0.002, 0.123, 0.15, 1],
            [1.275, 0.004, 0.127, 0.165, 1],
            [1.232, 0.004, 0.126, 0.167, 1],
            [1.145, 0.004, 0.121, 0.161, 0.78],
            [1.1, 0.004, 0.12, 0.16, 0.6],
            [1.03, 0.002, 0.123, 0.166, 0.25],
            [0.962, -0.004, 0.13, 0.176, 0],
          ] as const
        ).map(on),
        { a0: -1.5, a1: 1.5, caps: false },
      );
    };
    strip(0, 0.006, '#3a3f45');
    for (const z of [-0.085, 0.085]) strip(z, 0.018, REFLECTIVE);
  }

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
    // Faces and necks are skin, not cloth.
    material: color === look.skin && material === 'fabric' ? 'skin' : material,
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
  const shell = (y: number, rx: number, rz: number, x = -0.002) => head(y, x, rx, rz, look.helmet, 'plastic');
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
      ...head(y, 0.012, 0.106 * k, 0.086 * k, '#6f8494', 'plastic'),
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
      // Coated work gloves.
      material: color === GLOVE ? 'rubber' : 'fabric',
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
        shoulder + 0.036,
        0.03,
        0.03,
        look.shirt,
        [
          ['chest', 0.7],
          [of('upperArm'), 0.3],
        ],
        -0.004,
        -0.048,
      ),
      ring(
        shoulder + 0.018,
        0.05,
        0.047,
        look.shirt,
        [
          ['chest', 0.5],
          [of('upperArm'), 0.5],
        ],
        -0.002,
        -0.022,
      ),
      ring(
        shoulder - 0.025,
        0.058,
        0.052,
        look.shirt,
        [
          ['chest', 0.2],
          [of('upperArm'), 0.8],
        ],
        0,
        -0.006,
      ),
      ring(shoulder - 0.075, 0.058, 0.051, look.shirt, upper),
      ring(shoulder - 0.15, 0.052, 0.048, look.shirt, upper),
      ring(shoulder - 0.22, 0.047, 0.045, look.shirt, upper),
      ring(elbow + 0.03, 0.044, 0.043, look.shirt, both(0.25)),
      ring(elbow, 0.044, 0.043, look.shirt, both(0.5)),
      ring(elbow - 0.03, 0.046, 0.044, look.shirt, both(0.75)),
      ring(elbow - 0.085, 0.046, 0.043, look.shirt, fore, 0.003),
      ring(elbow - 0.16, 0.039, 0.037, look.shirt, fore, 0.002),
      ring(wrist + 0.035, 0.032, 0.03, look.shirt, fore),
      ring(wrist + 0.03, 0.037, 0.034, GLOVE, fore),
      ring(wrist + 0.005, 0.033, 0.027, GLOVE, [
        [of('foreArm'), 0.4],
        [of('hand'), 0.6],
      ]),
      ring(wrist - 0.04, 0.042, 0.021, GLOVE, hand, 0.004),
      ring(wrist - 0.08, 0.044, 0.02, GLOVE, hand, 0.006, -0.002),
      ring(wrist - 0.115, 0.04, 0.017, GLOVE, hand, 0.007, -0.01),
      ring(wrist - 0.145, 0.034, 0.014, GLOVE, hand, 0.006, -0.024),
      ring(wrist - 0.165, 0.026, 0.011, GLOVE, hand, 0.004, -0.036),
      ring(wrist - 0.174, 0.011, 0.006, GLOVE, hand, 0.003, -0.042),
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
      leg(pelvis - 0.16, 0.09, 0.078, look.trousers, up, 0.002),
      leg(pelvis - 0.25, 0.08, 0.07, look.trousers, up, 0.005),
      leg(knee + 0.1, 0.067, 0.062, look.trousers, up, 0.006),
      leg(knee + 0.035, 0.061, 0.057, look.trousers, bent(0.25), 0.009),
      leg(knee, 0.06, 0.056, look.trousers, bent(0.5), 0.009),
      leg(knee - 0.035, 0.059, 0.055, look.trousers, bent(0.75), 0.004),
      leg(knee - 0.11, 0.062, 0.056, look.trousers, low, -0.011),
      leg(knee - 0.17, 0.06, 0.054, REFLECTIVE, low, -0.013),
      leg(knee - 0.21, 0.057, 0.052, look.trousers, low, -0.011),
      leg(ankle + 0.06, 0.05, 0.047, look.trousers, low, -0.004),
      leg(
        ankle - 0.025,
        0.057,
        0.052,
        look.trousers,
        [
          [of('shin'), 0.8],
          [of('foot'), 0.2],
        ],
        0.003,
      ),
    ]);
    // Shoes bend at the ball of the foot.
    const shoe = (x: number, y: number, ry: number, rz: number, color: string, toes = 0): Ring => ({
      at: [x, y, zl + side * 0.004],
      r: [ry, rz],
      color,
      bones:
        toes <= 0
          ? [[of('foot'), 1]]
          : toes >= 1
            ? [[of('toes'), 1]]
            : [
                [of('foot'), 1 - toes],
                [of('toes'), toes],
              ],
      // Leather uppers, rubber soles.
      material: color === SOLE ? 'rubber' : 'dark',
    });
    s.loft(
      [
        shoe(-0.08, 0.04, 0.016, 0.02, SHOE),
        shoe(-0.07, 0.048, 0.042, 0.035, SHOE),
        shoe(-0.035, 0.06, 0.065, 0.041, SHOE),
        shoe(0.02, 0.06, 0.066, 0.041, SHOE),
        shoe(0.07, 0.045, 0.053, 0.044, SHOE),
        shoe(0.11, 0.035, 0.044, 0.048, SHOE, 0.25),
        shoe(0.145, 0.031, 0.04, 0.049, SHOE, 0.8),
        shoe(0.18, 0.027, 0.034, 0.043, SHOE, 1),
        shoe(0.2, 0.023, 0.024, 0.031, SHOE, 1),
        shoe(0.209, 0.02, 0.012, 0.016, SHOE, 1),
      ],
      { lying: true, floor: 0.012 },
    );
    s.loft(
      [
        shoe(-0.084, 0.008, 0.008, 0.034, SOLE),
        shoe(0.02, 0.008, 0.008, 0.042, SOLE),
        shoe(0.1, 0.008, 0.008, 0.05, SOLE, 0.15),
        shoe(0.14, 0.008, 0.008, 0.052, SOLE, 0.85),
        shoe(0.18, 0.008, 0.008, 0.046, SOLE, 1),
        shoe(0.21, 0.008, 0.008, 0.024, SOLE, 1),
      ],
      { lying: true, floor: 0 },
    );
  }
  return shareShape(s.build(), fine ? 'fine' : near ? 'near' : 'far');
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

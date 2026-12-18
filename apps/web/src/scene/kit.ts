import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { compact, indexed } from './materials/compact';
import type { Surface } from './materials/surfaces';

export type { Surface };
export type V3 = [number, number, number];
export type Axis = 'x' | 'y' | 'z';
/** 0 simplified, 1 standard, 2 detailed. */
export type Lod = 0 | 1 | 2;

export interface Part {
  surface: Surface;
  geometry: THREE.BufferGeometry;
}

const AXIS_ROTATION: Record<Axis, V3> = { x: [0, 0, Math.PI / 2], y: [0, 0, 0], z: [Math.PI / 2, 0, 0] };
export const range = (n: number) => Array.from({ length: n }, (_, i) => i);

let currentLod: Lod = 1;
/** Level of detail for geometry built inside `f`. */
export function withLod<T>(lod: Lod, f: () => T): T {
  const before = currentLod;
  currentLod = lod;
  try {
    return f();
  } finally {
    currentLod = before;
  }
}
export const lod = (): Lod => currentLod;

/** An operator's stop button: the middle of its mounting face, and the way that face looks (turn about y, 0 = +z). */
export interface Control {
  at: V3;
  facing: number;
}
let controls: Control[] | null = null;
/** Builds with `f`, and returns with it the stop buttons of the control panels it built, in the order they were built. */
export function withControls<T>(f: () => T): [T, Control[]] {
  const before = controls;
  const found: Control[] = [];
  controls = found;
  try {
    return [f(), found];
  } finally {
    controls = before;
  }
}

/** Points on an arc in the plane perpendicular to x, as [x, y, z]. Angles in radians from +z toward +y. */
export const arcX = (x: number, cy: number, cz: number, r: number, a0: number, a1: number, n = 6): V3[] =>
  range(n + 1).map((i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [x, cy + Math.sin(a) * r, cz + Math.cos(a) * r];
  });
/** Points on an arc in the plane perpendicular to z. Angles from +x toward +y. */
export const arcZ = (z: number, cx: number, cy: number, r: number, a0: number, a1: number, n = 6): V3[] =>
  range(n + 1).map((i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, z];
  });

const cylinders = new Map<string, THREE.CylinderGeometry>();
/**
 * A cylinder of radius `r` and length `length`, from one of unit size made once for each number of sides: building
 * a cylinder anew each time was most of the time it took to put a roof together, with its hundreds of ladder rungs.
 */
export function cylinder(r: number, length: number, seg: number, open = false): THREE.BufferGeometry {
  const key = `${seg}|${open}`;
  let unit = cylinders.get(key);
  if (!unit) cylinders.set(key, (unit = new THREE.CylinderGeometry(1, 1, 1, seg, 1, open)));
  return unit.clone().scale(r, length, r);
}

/** Collects primitives and merges them into one vertex-coloured geometry per surface. */
export class Builder {
  private parts = new Map<Surface, THREE.BufferGeometry[]>();
  /** Set while drawing inside `placed`. */
  private frame: THREE.Matrix4 | null = null;
  readonly lod = currentLod;

  /** `grounded` geometry stands on the floor, so its lower part is darkened like a contact shadow. */
  constructor(private readonly grounded = false) {}

  private seg(n: number): number {
    return this.lod === 0 ? Math.max(6, Math.round(n * 0.5)) : this.lod === 2 ? Math.round(n * 1.35) : n;
  }

  /** Detail left out of the LOW preset. */
  fine(f: (b: this) => unknown): this {
    if (this.lod > 0) f(this);
    return this;
  }

  /** Draws in a frame of its own: moved to `pos`, and turned by `angle` about the vertical. */
  placed(pos: V3, angle: number, f: (b: this) => unknown): this {
    const before = this.frame;
    const m = new THREE.Matrix4().makeRotationY(angle).setPosition(...pos);
    this.frame = before ? before.clone().multiply(m) : m;
    f(this);
    this.frame = before;
    return this;
  }

  /** Adds a shape made for the purpose: one with an index is used as it is, and changed. */
  add(
    surface: Surface,
    color: string,
    geometry: THREE.BufferGeometry,
    pos: V3 = [0, 0, 0],
    rot: V3 = [0, 0, 0],
  ): this {
    // Corners stay shared as the shape made them, and a shape without an index gets one. A shape with an index is
    // taken over and changed: every caller hands in one made for the purpose.
    const g = indexed(geometry);
    g.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(...pos),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
        new THREE.Vector3(1, 1, 1),
      ),
    );
    if (this.frame) g.applyMatrix4(this.frame);
    for (const name of Object.keys(g.attributes))
      if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    g.clearGroups();
    const c = new THREE.Color(color);
    const p = g.attributes['position']!;
    const colors = new Float32Array(p.count * 3);
    const shade = this.grounded && surface !== 'glow' && surface !== 'window';
    for (let i = 0; i < p.count; i++) {
      const k = shade ? 0.6 + 0.4 * Math.min(1, Math.max(0, p.getY(i) / 0.8)) : 1;
      colors.set([c.r * k, c.g * k, c.b * k], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const list = this.parts.get(surface) ?? [];
    list.push(g);
    this.parts.set(surface, list);
    return this;
  }

  // ---- primitives

  box(surface: Surface, color: string, size: V3, pos: V3, rot?: V3): this {
    return this.add(surface, color, new THREE.BoxGeometry(...size), pos, rot);
  }
  /** Box with softened edges, for machine bodies. */
  body(color: string, size: V3, pos: V3, radius = 0.06, surface: Surface = 'paint', rot?: V3): this {
    const r = Math.min(radius, ...size.map((s) => s / 2.2));
    return this.add(surface, color, new RoundedBoxGeometry(...size, this.lod === 0 ? 1 : 2, r), pos, rot);
  }
  cyl(surface: Surface, color: string, r: number, length: number, pos: V3, axis: Axis = 'y', seg = 24): this {
    return this.add(
      surface,
      color,
      new THREE.CylinderGeometry(r, r, length, this.seg(seg)),
      pos,
      AXIS_ROTATION[axis],
    );
  }
  /**
   * Open-ended tube: something can be seen through it, or put in it. Surfaces are only drawn from the front, so the
   * wall seen from inside is a second tube with `inside` set.
   */
  tube(
    surface: Surface,
    color: string,
    r: number,
    length: number,
    pos: V3,
    axis: Axis = 'y',
    seg = 24,
    inside = false,
  ): this {
    const g = new THREE.CylinderGeometry(r, r, length, this.seg(seg), 1, true);
    if (inside) {
      const normal = g.attributes['normal']!;
      for (let i = 0; i < normal.count; i++)
        normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));
      const index = g.index!;
      for (let i = 0; i < index.count; i += 3) {
        const a = index.getX(i);
        index.setX(i, index.getX(i + 1));
        index.setX(i + 1, a);
      }
    }
    return this.add(surface, color, g, pos, AXIS_ROTATION[axis]);
  }
  cone(
    surface: Surface,
    color: string,
    rTop: number,
    rBottom: number,
    h: number,
    pos: V3,
    seg = 24,
    rot?: V3,
  ): this {
    return this.add(surface, color, new THREE.CylinderGeometry(rTop, rBottom, h, this.seg(seg)), pos, rot);
  }
  dome(surface: Surface, color: string, r: number, pos: V3, rot?: V3, flat = 1): this {
    const g = new THREE.SphereGeometry(r, this.seg(26), this.seg(10), 0, Math.PI * 2, 0, Math.PI / 2);
    if (flat !== 1) g.scale(1, flat, 1);
    return this.add(surface, color, g, pos, rot);
  }
  ring(surface: Surface, color: string, r: number, tube: number, pos: V3, rot?: V3): this {
    return this.add(surface, color, new THREE.TorusGeometry(r, tube, 8, this.seg(28)), pos, rot);
  }
  /** Straight round bar between two points. */
  rod(surface: Surface, color: string, r: number, a: V3, b: V3, seg = 10): this {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      vb.clone().sub(va).normalize(),
    );
    const e = new THREE.Euler().setFromQuaternion(q);
    const g = new THREE.CylinderGeometry(
      r,
      r,
      va.distanceTo(vb),
      seg <= 4 ? seg : this.seg(seg),
      1,
      seg <= 4,
    );
    const mid = va.add(vb).multiplyScalar(0.5);
    return this.add(surface, color, g, [mid.x, mid.y, mid.z], [e.x, e.y, e.z]);
  }
  /** Yarn: as few triangles as possible, because there are hundreds. */
  thread(color: string, points: V3[], r = 0.006): this {
    for (let i = 1; i < points.length; i++) this.rod('fabric', color, r, points[i - 1]!, points[i]!, 3);
    return this;
  }
  pipe(color: string, r: number, points: V3[], surface: Surface = 'metal'): this {
    for (const p of points.slice(1, -1))
      this.add(surface, color, new THREE.SphereGeometry(r * 1.12, this.seg(12), this.seg(8)), p);
    for (let i = 1; i < points.length; i++) this.rod(surface, color, r, points[i - 1]!, points[i]!, 14);
    return this;
  }
  /** Flexible cable through the given points. */
  cable(color: string, r: number, points: V3[]): this {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    return this.add('dark', color, new THREE.TubeGeometry(curve, this.seg(14), r, 5));
  }
  /** Flat panel of wire mesh. `normal` is the axis it faces. */
  screen(color: string, w: number, h: number, pos: V3, normal: Axis): this {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes['uv'] as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
    return this.add(
      'mesh',
      color,
      g,
      pos,
      normal === 'z' ? [0, 0, 0] : normal === 'x' ? [0, Math.PI / 2, 0] : [-Math.PI / 2, 0, 0],
    );
  }
  /**
   * Continuous web following `points`; `across` is the direction of its width. Scrolls on web surfaces. `rate` is how
   * fast it moves compared with the other webs of the machine.
   */
  ribbon(surface: Surface, color: string, points: V3[], width: number, across: 'x' | 'z', rate = 1): this {
    const pos: number[] = [];
    const uv: number[] = [];
    const normal: number[] = [];
    const w = new THREE.Vector3(across === 'x' ? width / 2 : 0, 0, across === 'z' ? width / 2 : 0);
    let len = 0;
    for (let i = 1; i < points.length; i++) {
      const a = new THREE.Vector3(...points[i - 1]!);
      const b = new THREE.Vector3(...points[i]!);
      const step = a.distanceTo(b);
      if (step < 1e-6) continue;
      const n = new THREE.Vector3().crossVectors(b.clone().sub(a), w).normalize();
      const [a0, a1, b0, b1] = [a.clone().sub(w), a.clone().add(w), b.clone().sub(w), b.clone().add(w)];
      for (const [p, u, vv] of [
        [a0, len, 0],
        [b0, len + step, 0],
        [a1, len, 1],
        [a1, len, 1],
        [b0, len + step, 0],
        [b1, len + step, 1],
      ] as const) {
        pos.push(p.x, p.y, p.z);
        uv.push(u / rate, vv);
        normal.push(n.x, n.y, n.z);
      }
      len += step;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return this.add(surface, color, g);
  }

  // ---- recurring industrial details

  /** Levelling feet under a rectangular base. */
  feet(w: number, d: number): this {
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        this.cyl('dark', '#2a313a', 0.11, 0.05, [(x * w) / 2, 0.025, (z * d) / 2], 'y', 14);
        this.cyl('metal', '#8c97a4', 0.04, 0.16, [(x * w) / 2, 0.1, (z * d) / 2], 'y', 8);
      }
    return this;
  }
  /** Operator terminal on a post. `facing` is a rotation about y. */
  panel(x: number, z: number, facing = 0): this {
    const s = Math.sin(facing);
    const c = Math.cos(facing);
    const at = (dx: number, y: number, dz: number): V3 => [x + dx * c + dz * s, y, z - dx * s + dz * c];
    this.box('dark', '#39424d', [0.34, 0.03, 0.34], at(0, 0.015, 0), [0, facing, 0]);
    this.box('metal', '#9aa5b1', [0.08, 1.15, 0.08], at(0, 0.6, 0), [0, facing, 0]);
    this.screenUnit(at(0, 1.38, 0.02), facing);
    return this;
  }
  /** Touch screen with buttons, at any position. */
  screenUnit(at: V3, facing = 0): this {
    const s = Math.sin(facing);
    const c = Math.cos(facing);
    const p = (dx: number, dy: number, dz: number): V3 => [
      at[0] + dx * c + dz * s,
      at[1] + dy,
      at[2] - dx * s + dz * c,
    ];
    const r: V3 = [0, facing, 0];
    this.body('#d3dae1', [0.6, 0.48, 0.14], p(0, 0, 0), 0.03, 'paint', r);
    this.box('dark', '#10161e', [0.5, 0.3, 0.02], p(0, 0.05, 0.07), r);
    this.box('glow', '#0d3346', [0.46, 0.26, 0.01], p(0, 0.05, 0.08), r);
    this.fine(() => {
      this.box('glow', '#2aa7c9', [0.46, 0.035, 0.012], p(0, 0.162, 0.081), r);
      for (const [i, h] of [0.05, 0.1, 0.075, 0.13, 0.09].entries())
        this.box(
          'glow',
          i === 3 ? '#3fc99a' : '#2f7f9e',
          [0.035, h, 0.012],
          p(-0.18 + i * 0.05, -0.06 + h / 2, 0.081),
          r,
        );
      this.box('glow', '#7fb6cc', [0.13, 0.02, 0.012], p(0.13, 0.08, 0.081), r);
      this.box('glow', '#7fb6cc', [0.09, 0.02, 0.012], p(0.11, 0.04, 0.081), r);
    });
    // The stop button stands out of a yellow plate. The one of the first panel of a machine works: see MachineControls.
    this.cyl('paint', '#c9302c', 0.035, 0.05, p(0.2, -0.17, 0.09), 'z', 12);
    this.box('paint', '#e3b21f', [0.1, 0.1, 0.01], p(0.2, -0.17, 0.07), r);
    if (!this.frame) controls?.push({ at: p(0.2, -0.17, 0.075), facing });
    for (const i of [0, 1, 2])
      this.box(
        'paint',
        ['#2f9e6b', '#30363f', '#2f6db0'][i]!,
        [0.045, 0.045, 0.03],
        p(-0.2 + i * 0.08, -0.17, 0.08),
        r,
      );
    return this;
  }
  /** Terminal hanging from a swing arm: foot of the arm, elbow height, then reach toward +x/-x and +z. */
  pendant(x: number, z: number, top: number, reach: number, facing = 0): this {
    const r = Math.sign(reach) || 1;
    this.rod('metal', '#aeb9c4', 0.035, [x, top - 1.2, z], [x, top, z]);
    this.rod('metal', '#aeb9c4', 0.035, [x, top, z], [x + reach, top, z]);
    this.rod('metal', '#aeb9c4', 0.03, [x + reach, top, z], [x + reach, top - 0.3, z]);
    this.cyl('dark', '#39424d', 0.06, 0.12, [x + reach * 0.5 * r * r, top, z], 'y', 12);
    return this.screenUnit([x + reach, top - 0.52, z + 0.02], facing);
  }
  /** Electrical cabinet. */
  cabinet(x: number, z: number, w = 0.9, h = 1.9, d = 0.5, color = '#c3ccd6'): this {
    const f = z + d / 2;
    this.box('dark', '#39424d', [w * 0.98, 0.1, d * 0.96], [x, 0.05, z]);
    this.body(color, [w, h - 0.1, d], [x, h / 2 + 0.05, z], 0.025);
    this.fine(() => {
      this.box('dark', '#77828f', [0.014, h * 0.86, 0.01], [x, h / 2 + 0.04, f + 0.004]);
      for (const s of [-1, 1])
        this.box('dark', '#2a313a', [0.03, 0.18, 0.03], [x + s * 0.07, h * 0.55, f + 0.012]);
      for (const k of range(5))
        this.box('dark', '#7f8a97', [w * 0.34, 0.018, 0.012], [x - w * 0.24, 0.28 + k * 0.05, f + 0.004]);
      this.add(
        'paint',
        '#e3b21f',
        new THREE.CircleGeometry(0.075, 3),
        [x + w * 0.24, h * 0.78, f + 0.006],
        [0, 0, Math.PI / 2],
      );
      this.box('paint', '#eef2f5', [0.2, 0.07, 0.01], [x - w * 0.24, h * 0.86, f + 0.006]);
    });
    return this;
  }
  /** Reel with two flanges. Coloured marks make rotation visible. */
  reel(color: string, r: number, width: number, pos: V3, axis: Axis, flange = '#aab4bf'): this {
    const off = (o: number): V3 => [
      pos[0] + (axis === 'x' ? o : 0),
      pos[1] + (axis === 'y' ? o : 0),
      pos[2] + (axis === 'z' ? o : 0),
    ];
    this.cyl('fabric', color, r, width, pos, axis, 26);
    for (const o of [-width / 2, width / 2]) {
      this.cyl('metal', flange, r * 1.15, 0.025, off(o), axis, 26);
      const face = o + Math.sign(o) * 0.016;
      this.cyl('dark', '#39424d', r * 0.24, 0.02, off(face), axis, 12);
      for (const k of this.lod === 0 ? [0] : [0, 1, 2]) {
        const a = (k * Math.PI) / 3;
        const s: V3 =
          axis === 'x'
            ? [0.012, r * 2.1, r * 0.12]
            : axis === 'y'
              ? [r * 2.1, 0.012, r * 0.12]
              : [r * 2.1, r * 0.12, 0.012];
        this.box(
          'dark',
          '#59636f',
          s,
          off(face),
          axis === 'x' ? [a, 0, 0] : axis === 'y' ? [0, a, 0] : [0, 0, a],
        );
      }
    }
    return this;
  }
  /** Wound yarn package on a spindle. */
  bobbin(color: string, pos: V3, r = 0.14, h = 0.3): this {
    this.cone('fabric', color, r * 0.62, r, h, pos, 14);
    this.cone('paint', '#3f6f8f', r * 0.28, r * 0.34, h + 0.08, pos, 8);
    return this;
  }
  /** Belt conveyor along x with a belt that moves. `y` is the carrying surface; `rate` as for `ribbon`. */
  conveyor(
    x0: number,
    x1: number,
    z: number,
    y: number,
    width: number,
    color = '#2b323b',
    rate = 1,
    /** Stretches [from, to] without handrails, where goods are taken off sideways. */
    open: readonly (readonly [number, number])[] = [],
  ): this {
    const r = 0.06;
    const cx = (x0 + x1) / 2;
    const len = x1 - x0;
    const cy = y - r;
    this.ribbon(
      'belt',
      color,
      [
        [x0, y, z],
        ...arcZ(z, x1, cy, r, Math.PI / 2, -Math.PI / 2, 5),
        [x0, cy - r, z],
        ...arcZ(z, x0, cy, r, -Math.PI / 2, (-3 * Math.PI) / 2, 5),
      ],
      width * 0.84,
      'z',
      rate,
    );
    for (const s of [-1, 1]) {
      // side frames end level with the belt, so that goods slide over them
      this.box('metal', '#b9c3cd', [len + 0.1, 0.15, 0.035], [cx, y - 0.077, z + (s * width) / 2]);
      this.fine(() => {
        let from = x0 + 0.1;
        for (const [a, b] of [...open, [x1 - 0.1, x1] as const]) {
          if (a - from > 0.05) {
            const [h, w] = [y + 0.16, z + s * width * 0.44];
            this.rod('metal', '#d5dce3', 0.014, [from, h, w], [a, h, w], 6);
          }
          from = b;
        }
      });
    }
    for (const x of [x0, x1]) this.cyl('metal', '#8c97a4', r * 0.95, width * 0.9, [x, cy, z], 'z', 14);
    const n = Math.max(2, Math.round(len / 1.5) + 1);
    for (const i of range(n)) {
      const x = x0 + 0.15 + ((len - 0.3) * i) / (n - 1);
      for (const s of [-1, 1]) {
        this.box('metal', '#8f9aa6', [0.06, cy, 0.06], [x, cy / 2, z + (s * width) / 2]);
        this.fine(() => {
          this.cyl('dark', '#2a313a', 0.06, 0.03, [x, 0.015, z + (s * width) / 2], 'y', 10);
          if (open.some(([a, b]) => x > a - 0.02 && x < b + 0.02)) return;
          this.rod(
            'metal',
            '#aeb9c4',
            0.01,
            [x, y - 0.05, z + (s * width) / 2],
            [x, y + 0.16, z + s * width * 0.46],
            5,
          );
        });
      }
      this.fine(() => this.box('metal', '#8f9aa6', [0.04, 0.04, width], [x, cy * 0.35, z]));
    }
    return this;
  }
  /** Bed of rollers along z (static). */
  rollerBed(x: number, z0: number, z1: number, y: number, width: number): this {
    const len = z1 - z0;
    for (const s of [-1, 1])
      this.box('metal', '#b9c3cd', [0.05, 0.16, len], [x + (s * width) / 2, y - 0.06, (z0 + z1) / 2]);
    const n = Math.round(len / 0.24);
    for (const i of range(n))
      this.cyl('metal', '#d6dde4', 0.055, width - 0.06, [x, y - 0.055, z0 + ((i + 0.5) * len) / n], 'x', 10);
    for (const s of [-1, 1])
      for (const z of [z0 + 0.15, z1 - 0.15])
        this.box('paint', '#5f6b79', [0.08, y, 0.08], [x + (s * width) / 2, y / 2, z]);
    return this;
  }
  /** Aluminium safety enclosure: glazed or mesh panels on a base at `y0`. */
  guard(
    w: number,
    h: number,
    d: number,
    pos: V3,
    y0 = 0,
    fill: 'glass' | 'mesh' = 'glass',
    frame = '#c8d0d9',
  ): this {
    const [cx, , cz] = pos;
    const t = 0.055;
    const posts = (along: number) => Math.max(1, Math.round(along / 1.5));
    for (const z of [-1, 1]) {
      const n = posts(w);
      for (const i of range(n + 1))
        this.box('metal', frame, [t, h, t], [cx - w / 2 + (w * i) / n, y0 + h / 2, cz + (z * d) / 2]);
    }
    for (const y of [y0 + 0.03, y0 + h]) {
      for (const z of [-1, 1]) this.box('metal', frame, [w, t, t], [cx, y, cz + (z * d) / 2]);
      for (const x of [-1, 1]) this.box('metal', frame, [t, t, d], [cx + (x * w) / 2, y, cz]);
    }
    for (const z of [-1, 1])
      if (fill === 'glass')
        this.box('glass', '#b9dfee', [w - t, h - t, 0.012], [cx, y0 + h / 2, cz + (z * d) / 2]);
      else this.screen('#8f9aa6', w - t, h - t, [cx, y0 + h / 2, cz + (z * d) / 2], 'z');
    for (const x of [-1, 1])
      if (fill === 'glass')
        this.box('glass', '#b9dfee', [0.012, h - t, d - t], [cx + (x * w) / 2, y0 + h / 2, cz]);
      else this.screen('#8f9aa6', d - t, h - t, [cx + (x * w) / 2, y0 + h / 2, cz], 'x');
    this.fine(() => {
      // door handle, hinges and interlock
      this.box('dark', '#20262e', [0.03, 0.24, 0.05], [cx + 0.1, y0 + h * 0.5, cz + d / 2 + 0.03]);
      this.box('paint', '#c9302c', [0.08, 0.14, 0.05], [cx - w / 2 + 0.12, y0 + h - 0.16, cz + d / 2 + 0.03]);
    });
    return this;
  }
  /** Yellow/black caution strip. */
  hazard(size: V3, pos: V3): this {
    const n = Math.max(3, Math.round(size[0] / (this.lod === 0 ? 0.4 : 0.16)));
    for (const i of range(n))
      this.box(
        'paint',
        i % 2 ? '#1c2026' : '#dba91b',
        [size[0] / n, size[1], size[2]],
        [pos[0] - size[0] / 2 + (size[0] * (i + 0.5)) / n, pos[1], pos[2]],
      );
    return this;
  }
  /** Finned electric motor. */
  motor(x: number, y: number, z: number, axis: Axis = 'x', scale = 1, color = '#2c5f93'): this {
    const k = scale;
    const off = (o: number): V3 => [
      x + (axis === 'x' ? o : 0),
      y + (axis === 'y' ? o : 0),
      z + (axis === 'z' ? o : 0),
    ];
    this.cyl('paint', color, 0.18 * k, 0.46 * k, off(0), axis, 20);
    this.fine(() => {
      for (const i of range(6))
        this.cyl('paint', color, 0.205 * k, 0.018 * k, off((-0.17 + i * 0.068) * k), axis, 20);
    });
    this.cyl('dark', '#2a313a', 0.19 * k, 0.1 * k, off(-0.27 * k), axis, 20);
    this.cyl('metal', '#aeb9c4', 0.045 * k, 0.3 * k, off(0.32 * k), axis, 12);
    this.box(
      'paint',
      color,
      [0.17 * k, 0.12 * k, 0.17 * k],
      [x, y + (axis === 'y' ? 0 : 0.2 * k), z + (axis === 'y' ? 0.2 * k : 0)],
    );
    if (axis !== 'y')
      this.box(
        'dark',
        '#39424d',
        axis === 'x' ? [0.4 * k, 0.05 * k, 0.3 * k] : [0.3 * k, 0.05 * k, 0.4 * k],
        [x, y - 0.2 * k, z],
      );
    return this;
  }
  /** Centrifugal pump driven by a motor along x. */
  pump(x: number, y: number, z: number, scale = 1): this {
    const k = scale;
    this.motor(x - 0.4 * k, y, z, 'x', 1.15 * k, '#2f6e5a');
    this.cyl('paint', '#2d6f9f', 0.3 * k, 0.2 * k, [x + 0.15 * k, y, z], 'x', 24);
    this.cyl('paint', '#2d6f9f', 0.12 * k, 0.3 * k, [x + 0.32 * k, y, z], 'x', 16);
    this.cyl('metal', '#aeb9c4', 0.18 * k, 0.04 * k, [x + 0.46 * k, y, z], 'x', 18);
    this.cyl('paint', '#2d6f9f', 0.1 * k, 0.4 * k, [x + 0.15 * k, y + 0.3 * k, z], 'y', 14);
    this.box('dark', '#39424d', [1.3 * k, 0.08, 0.5 * k], [x - 0.1 * k, Math.max(0.04, y - 0.3 * k), z]);
    return this;
  }
  /** Pipe flange. */
  flange(pos: V3, r: number, axis: Axis): this {
    for (const o of [-0.022, 0.022])
      this.cyl(
        'metal',
        '#9aa5b1',
        r * 1.6,
        0.03,
        [pos[0] + (axis === 'x' ? o : 0), pos[1] + (axis === 'y' ? o : 0), pos[2] + (axis === 'z' ? o : 0)],
        axis,
        16,
      );
    return this;
  }
  /** Hand valve, or an actuated one, on a pipe running along `axis`. */
  valve(pos: V3, axis: Axis, actuated = false, r = 0.1): this {
    this.flange(pos, r, axis);
    this.cyl('paint', '#4b5765', r * 1.25, r * 2, pos, axis, 14);
    const top: V3 = [pos[0], pos[1] + r * 3, pos[2]];
    this.rod('metal', '#aeb9c4', r * 0.25, pos, top, 8);
    if (actuated) {
      this.body('#d9a520', [r * 4.2, r * 2, r * 2], top, 0.03);
      this.cyl('dark', '#20262e', r * 0.5, r * 0.6, [top[0], top[1] + r * 1.2, top[2]], 'y', 10);
    } else {
      this.ring('paint', '#b8352f', r * 1.5, r * 0.22, top, [Math.PI / 2, 0, 0]);
      for (const a of [0, Math.PI / 2])
        this.box('paint', '#b8352f', [r * 3, r * 0.2, r * 0.25], top, [0, a, 0]);
    }
    return this;
  }
  /** Pressure gauge facing +z. */
  gauge(pos: V3, r = 0.11): this {
    this.cyl('metal', '#9aa5b1', r, 0.05, pos, 'z', 20);
    this.cyl('paint', '#f3f5f7', r * 0.86, 0.02, [pos[0], pos[1], pos[2] + 0.022], 'z', 20);
    this.box(
      'dark',
      '#c9302c',
      [r * 0.1, r * 0.8, 0.01],
      [pos[0] + r * 0.18, pos[1] + r * 0.2, pos[2] + 0.036],
      [0, 0, -0.6],
    );
    return this;
  }
  /** Tubular handrail along x or z, at height `y` (floor of the platform). */
  railing(a: V3, b: V3, height = 1): this {
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 1.2));
    for (const i of range(n + 1)) {
      const t = i / n;
      const p: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      this.rod('paint', '#e0ad1e', 0.025, p, [p[0], p[1] + height, p[2]], 8);
    }
    for (const h of [height, height * 0.55])
      this.rod('paint', '#e0ad1e', 0.025, [a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], 8);
    this.box(
      'paint',
      '#e0ad1e',
      [Math.abs(b[0] - a[0]) + 0.02, 0.1, Math.abs(b[2] - a[2]) + 0.02],
      [(a[0] + b[0]) / 2, a[1] + 0.05, (a[2] + b[2]) / 2],
    );
    return this;
  }
  /** Ladder standing at `pos`, climbing to `top`, rungs along x. */
  ladder(pos: V3, top: number, width = 0.5): this {
    for (const s of [-1, 1])
      this.rod(
        'paint',
        '#e0ad1e',
        0.025,
        [pos[0] + (s * width) / 2, pos[1], pos[2]],
        [pos[0] + (s * width) / 2, top, pos[2]],
        8,
      );
    for (let y = pos[1] + 0.25; y < top; y += 0.28)
      this.rod(
        'metal',
        '#aeb9c4',
        0.016,
        [pos[0] - width / 2, y, pos[2]],
        [pos[0] + width / 2, y, pos[2]],
        6,
      );
    return this;
  }
  /** Ring of bolt heads facing along `axis`. */
  bolts(pos: V3, r: number, n: number, axis: Axis, size = 0.03): this {
    return this.fine(() => {
      for (const i of range(n)) {
        const a = (i * Math.PI * 2) / n;
        const [c, s] = [Math.cos(a) * r, Math.sin(a) * r];
        this.cyl(
          'metal',
          '#7f8b98',
          size,
          size * 1.6,
          axis === 'x'
            ? [pos[0], pos[1] + s, pos[2] + c]
            : axis === 'y'
              ? [pos[0] + c, pos[1], pos[2] + s]
              : [pos[0] + c, pos[1] + s, pos[2]],
          axis,
          6,
        );
      }
    });
  }
  /** Louvred vent on a face looking toward +z. */
  louvre(w: number, h: number, pos: V3): this {
    this.box('dark', '#20262e', [w, h, 0.01], pos);
    const n = Math.max(3, Math.round(h / 0.07));
    for (const i of range(n))
      this.box(
        'metal',
        '#9aa5b1',
        [w * 0.96, 0.02, 0.035],
        [pos[0], pos[1] - h / 2 + ((i + 0.5) * h) / n, pos[2] + 0.015],
        [0.6, 0, 0],
      );
    return this;
  }
  /** Rating plate on a face looking toward +z. */
  plate(pos: V3, w = 0.36): this {
    this.box('metal', '#d6dde4', [w, w * 0.45, 0.008], pos);
    return this.fine(() => {
      for (const i of range(3))
        this.box(
          'dark',
          '#39424d',
          [w * (0.75 - i * 0.15), w * 0.05, 0.004],
          [pos[0] - w * 0.06, pos[1] + w * (0.11 - i * 0.11), pos[2] + 0.005],
        );
    });
  }

  // ---- ancillaries that every industrial machine has somewhere: power, hydraulics, pneumatics, cabling

  /**
   * Hydraulic power unit standing on the floor: tank with sight glass and filler, motor and pump on the lid, return
   * filter, accumulator and valve manifold. `x`, `z` is the middle of the tank, which is `w` long along x.
   */
  hydraulicUnit(x: number, z: number, w = 1.1, d = 0.42, h = 0.55): this {
    this.body('#3c4a5a', [w, h, d], [x, h / 2, z], 0.03);
    this.box('dark', '#1d232b', [w + 0.04, 0.05, d + 0.04], [x, 0.025, z]);
    this.motor(x - w * 0.18, h + 0.19, z, 'x', 0.8, '#2c5f93');
    this.cyl('paint', '#6f7c89', 0.09, 0.2, [x + w * 0.12, h + 0.15, z], 'x', 14); // pump
    this.body('#59636f', [0.26, 0.16, 0.22], [x + w * 0.34, h + 0.08, z], 0.02, 'metal'); // manifold
    this.fine(() => {
      this.cyl('paint', '#c8692a', 0.07, 0.42, [x + w * 0.42, h * 0.55, z + d / 2 + 0.08], 'y', 14); // accumulator
      this.dome('paint', '#c8692a', 0.07, [x + w * 0.42, h * 0.55 + 0.21, z + d / 2 + 0.08]);
      this.cyl('metal', '#aab4bf', 0.055, 0.22, [x + w * 0.05, h + 0.11, z - d * 0.25], 'y', 12); // filter
      this.cyl('metal', '#d6dde4', 0.04, 0.05, [x - w * 0.42, h + 0.03, z], 'y', 10); // filler cap
      this.box('glass', '#ffd34d', [0.04, h * 0.5, 0.01], [x - w * 0.35, h * 0.5, z + d / 2 + 0.006]); // sight glass
      this.gauge([x + w * 0.34, h + 0.28, z + 0.12], 0.06);
      for (const k of [-1, 1])
        this.box('metal', '#aab4bf', [0.04, 0.03, 0.04], [x + w * 0.34 + k * 0.07, h + 0.18, z]);
    });
    return this;
  }

  /** Cable tray: an open channel of sheet steel with cables laid in it, along straight runs between points. */
  cableTray(points: V3[], width = 0.22): this {
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1]!, points[i]!];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (len < 1e-3) continue;
      const mid: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      const along = Math.abs(b[0] - a[0]) > Math.abs(b[2] - a[2]) ? 'x' : 'z';
      const vertical = Math.abs(b[1] - a[1]) > Math.max(Math.abs(b[0] - a[0]), Math.abs(b[2] - a[2]));
      if (vertical) {
        this.box('metal', '#9aa5b1', [width, len, 0.02], mid);
        this.box('dark', '#20262e', [width * 0.6, len, 0.05], [mid[0], mid[1], mid[2] + 0.03]);
        continue;
      }
      const size: V3 = along === 'x' ? [len, 0.015, width] : [width, 0.015, len];
      this.box('metal', '#9aa5b1', size, mid);
      for (const s of [-1, 1]) {
        const side: V3 = along === 'x' ? [len, 0.07, 0.012] : [0.012, 0.07, len];
        const at: V3 =
          along === 'x'
            ? [mid[0], mid[1] + 0.035, mid[2] + (s * width) / 2]
            : [mid[0] + (s * width) / 2, mid[1] + 0.035, mid[2]];
        this.box('metal', '#9aa5b1', side, at);
      }
      this.fine(() => {
        for (const k of [-0.05, 0.02, 0.07]) {
          const at: V3 =
            along === 'x' ? [mid[0], mid[1] + 0.025, mid[2] + k] : [mid[0] + k, mid[1] + 0.025, mid[2]];
          this.cyl('dark', k > 0.05 ? '#c8692a' : '#20262e', 0.016, len, at, along, 6);
        }
      });
    }
    return this;
  }

  /**
   * Energy chain for a moving carriage: a lower run on the floor of its tray, a bend of radius `r` and an upper run.
   * It starts at `a` and runs `length` along `axis`.
   */
  dragChain(a: V3, length: number, r = 0.12, axis: 'x' | 'z' = 'x', width = 0.1): this {
    const off = (s: number, y: number): V3 =>
      axis === 'x' ? [a[0] + s, a[1] + y, a[2]] : [a[0], a[1] + y, a[2] + s];
    const link: V3 = axis === 'x' ? [0.06, 0.04, width] : [width, 0.04, 0.06];
    const n = Math.max(2, Math.round(length / 0.065));
    for (const i of range(n)) this.box('dark', '#2a313a', link, off((i + 0.5) * (length / n), 0));
    for (const i of range(Math.round(n * 0.6)))
      this.box('dark', '#2a313a', link, off((i + 0.5) * (length / n), 2 * r));
    for (const i of range(7)) {
      const t = (i / 6) * Math.PI;
      const p = off(length + Math.sin(t) * r, r - Math.cos(t) * r);
      this.box('dark', '#2a313a', link, p, axis === 'x' ? [0, 0, -t] : [t, 0, 0]);
    }
    const tray: V3 = axis === 'x' ? [length + r, 0.012, width + 0.04] : [width + 0.04, 0.012, length + r];
    return this.box('metal', '#9aa5b1', tray, off((length + r) / 2, -0.026));
  }

  /** Pneumatic valve terminal on a face looking toward +z, with its air tubes. */
  valveTerminal(pos: V3, n = 6): this {
    const w = n * 0.05 + 0.08;
    this.body('#59636f', [w, 0.1, 0.08], pos, 0.01, 'metal');
    for (const i of range(n)) {
      const x = pos[0] - w / 2 + 0.065 + i * 0.05;
      this.body('#2a5f9c', [0.04, 0.12, 0.07], [x, pos[1] + 0.1, pos[2]], 0.008);
      this.fine(() => {
        this.box(
          'glow',
          i % 3 === 0 ? '#ffb020' : '#46e08a',
          [0.012, 0.012, 0.004],
          [x, pos[1] + 0.13, pos[2] + 0.037],
        );
        this.cable('#2f7fd0', 0.006, [
          [x, pos[1] + 0.17, pos[2]],
          [x, pos[1] + 0.26, pos[2] + 0.04],
          [x + 0.02, pos[1] + 0.34, pos[2] - 0.02],
        ]);
      });
    }
    return this;
  }

  /** Open bin standing on the floor, with a heap of what falls into it. */
  bin(at: V3, size: V3, color: string, item: (b: this, i: number) => unknown, n = 10): this {
    const [w, h, d] = size;
    const [x, y, z] = at;
    for (const s of [-1, 1]) {
      this.box('paint', color, [w, h, 0.02], [x, y + h / 2, z + (s * (d - 0.02)) / 2]);
      this.box('paint', color, [0.02, h, d], [x + (s * (w - 0.02)) / 2, y + h / 2, z]);
    }
    this.box('dark', '#161a20', [w - 0.03, h * 0.5, d - 0.03], [x, y + h * 0.25, z]);
    for (let i = 0; i < n; i++) {
      const [dx, dz] = [((i * 0.37) % 1) - 0.5, ((i * 0.61) % 1) - 0.5];
      this.placed(
        [x + dx * (w - 0.2), y + h * 0.5 + 0.03 + (i % 3) * 0.03, z + dz * (d - 0.2)],
        i * 1.3,
        (b) => item(b, i),
      );
    }
    return this;
  }

  build(): Part[] {
    return [...this.parts].map(([surface, list]) => {
      const merged = mergeGeometries(list, false);
      if (!merged) throw new Error('geometry merge failed');
      list.forEach((g) => g.dispose());
      const geometry = compact(merged);
      merged.dispose();
      return { surface, geometry };
    });
  }
}

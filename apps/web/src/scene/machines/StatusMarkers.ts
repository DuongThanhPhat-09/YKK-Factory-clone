import {
  type MachineDef,
  type MachinePlacement,
  type MachineStatus,
  PROFILES,
  STATUS_COLORS,
} from '@twin/shared';
import * as THREE from 'three';
import { statusOf } from '../../store/live';
import { Builder, type V3 } from '../kit';
import { MATERIALS } from '../materials/surfaces';
import { canvasTexture } from '../materials/textures';

const noRaycast = () => null;

/** Stack light: post with three dark lenses. The lit lens is drawn on top. */
const stackParts = (() => {
  const b = new Builder();
  for (const [i, c] of ['#17402b', '#4d3a10', '#4a1614'].entries())
    b.cyl('dark', c, 0.08, 0.12, [0, 0.08 + i * 0.13, 0], 'y', 14);
  b.cyl('dark', '#20262e', 0.085, 0.04, [0, 0.43, 0], 'y', 14);
  return b.build();
})();
/** Unit post, stretched from the floor to the light. */
const postParts = (() => {
  const b = new Builder();
  b.cyl('dark', '#59636f', 0.03, 1, [0, 0.5, 0], 'y', 8);
  return b.build();
})();
const lensGeometry = new THREE.CylinderGeometry(0.095, 0.095, 0.125, 16);
const lensMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
const stripGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const stripMaterial = new THREE.MeshBasicMaterial({
  transparent: true,
  opacity: 0.8,
  depthWrite: false,
  toneMapped: false,
});
const shadowMaterial = new THREE.MeshBasicMaterial({
  color: '#000000',
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
});

/** Which lens is lit: 0 bottom, 1 middle, 2 top. */
const LENS: Record<MachineStatus, number> = {
  RUNNING: 0,
  IDLE: 0,
  MAINTENANCE: 1,
  WARNING: 1,
  PAUSED: 1,
  FAULT: 2,
  OFFLINE: 1,
};
const WIDTH: Record<MachineStatus, number> = {
  RUNNING: 0.05,
  IDLE: 0.08,
  OFFLINE: 0.05,
  MAINTENANCE: 0.14,
  WARNING: 0.15,
  PAUSED: 0.12,
  FAULT: 0.2,
};
const COLORS = Object.fromEntries(
  Object.entries(STATUS_COLORS).map(([s, c]) => [s, new THREE.Color(c)]),
) as Record<MachineStatus, THREE.Color>;

const m = new THREE.Matrix4();
const c = new THREE.Color();

export interface Marked {
  def: MachineDef;
  beacon: V3;
}

/** Status lights, floor outlines and contact shadows for every machine on a floor, in a handful of draw calls. */
export class StatusMarkers {
  readonly group = new THREE.Group();
  private readonly stacks: THREE.InstancedMesh[];
  private readonly posts: THREE.InstancedMesh[];
  private readonly lenses: THREE.InstancedMesh;
  private readonly strips: THREE.InstancedMesh;
  private readonly shadows: THREE.InstancedMesh;
  private readonly base: THREE.Matrix4[];
  private readonly shown: string[];
  private highlight: string | null = null;

  constructor(private readonly items: Marked[]) {
    const n = items.length;
    this.base = items.map(() => new THREE.Matrix4());
    this.shown = items.map(() => '');
    this.stacks = stackParts.map((p) => new THREE.InstancedMesh(p.geometry, MATERIALS[p.surface], n));
    this.posts = postParts.map((p) => new THREE.InstancedMesh(p.geometry, MATERIALS[p.surface], n));
    this.lenses = new THREE.InstancedMesh(lensGeometry, lensMaterial, n);
    this.strips = new THREE.InstancedMesh(stripGeometry, stripMaterial, n * 4);
    shadowMaterial.alphaMap ??= softRect();
    this.shadows = new THREE.InstancedMesh(stripGeometry, shadowMaterial, n);
    this.shadows.renderOrder = -2;
    this.strips.renderOrder = 2;
    for (let i = 0; i < n; i++) this.lenses.setColorAt(i, c);
    for (let i = 0; i < n * 4; i++) this.strips.setColorAt(i, c);
    for (const o of [...this.stacks, ...this.posts, this.lenses, this.strips, this.shadows]) {
      o.raycast = noRaycast;
      o.frustumCulled = false;
      this.group.add(o);
    }
  }

  place(placements: Record<string, MachinePlacement>): void {
    this.items.forEach(({ def, beacon }, i) => {
      const p = placements[def.id] ?? def;
      const base = this.base[i]!;
      base.makeRotationY((-p.rotation * Math.PI) / 180).setPosition(p.x, 0, p.z);
      m.makeTranslation(...beacon).premultiply(base);
      for (const s of this.stacks) s.setMatrixAt(i, m);
      m.makeScale(1, beacon[1], 1).setPosition(beacon[0], 0, beacon[2]).premultiply(base);
      for (const s of this.posts) s.setMatrixAt(i, m);
      const [w, d] = PROFILES[def.type].footprint;
      m.makeScale(w * 1.16 + 0.5, 1, d * 1.16 + 0.5)
        .setPosition(0, 0.015, 0)
        .premultiply(base);
      this.shadows.setMatrixAt(i, m);
      this.shown[i] = '';
    });
    for (const s of [...this.stacks, ...this.posts, this.shadows]) s.instanceMatrix.needsUpdate = true;
  }

  /** Department drawn with a wider outline. */
  setHighlight(departmentId: string | null): void {
    if (departmentId === this.highlight) return;
    this.highlight = departmentId;
    this.shown.fill('');
  }

  update(time: number): void {
    const fault = 1.1 + 0.6 * Math.sin(time * 5);
    let matrices = false;
    let colors = false;
    for (let i = 0; i < this.items.length; i++) {
      const { def } = this.items[i]!;
      const status = statusOf(def.id);
      if (this.shown[i] !== status) {
        this.shown[i] = status;
        this.show(i, status);
        matrices = colors = true;
      }
      if (status === 'FAULT') {
        this.lenses.setColorAt(i, c.copy(COLORS.FAULT).multiplyScalar(fault));
        colors = true;
      }
    }
    if (matrices) {
      this.lenses.instanceMatrix.needsUpdate = true;
      this.strips.instanceMatrix.needsUpdate = true;
      this.strips.instanceColor!.needsUpdate = true;
    }
    if (colors) this.lenses.instanceColor!.needsUpdate = true;
  }

  private show(i: number, status: MachineStatus): void {
    const { def, beacon } = this.items[i]!;
    const base = this.base[i]!;
    const off = status === 'OFFLINE' ? 0 : 1;
    m.makeScale(off, off, off)
      .setPosition(beacon[0], beacon[1] + 0.08 + LENS[status] * 0.13, beacon[2])
      .premultiply(base);
    this.lenses.setMatrixAt(i, m);
    this.lenses.setColorAt(i, c.copy(COLORS[status]).multiplyScalar(1.5));

    const t = WIDTH[status] + (def.departmentId === this.highlight ? 0.06 : 0);
    const [w, d] = PROFILES[def.type].footprint;
    const [hw, hd] = [w / 2 + 0.12, d / 2 + 0.12];
    for (let k = 0; k < 4; k++) {
      const alongX = k < 2;
      const s = k % 2 ? 1 : -1;
      m.makeScale(alongX ? hw * 2 + t * 2 : t, 1, alongX ? t : hd * 2)
        .setPosition(alongX ? 0 : s * (hw + t / 2), 0.045, alongX ? s * (hd + t / 2) : 0)
        .premultiply(base);
      this.strips.setMatrixAt(i * 4 + k, m);
      this.strips.setColorAt(i * 4 + k, COLORS[status]);
    }
  }

  dispose(): void {
    for (const o of this.group.children) (o as THREE.InstancedMesh).dispose();
  }
}

/** Rectangle with a soft edge, used as alpha. */
function softRect(): THREE.Texture {
  const t = canvasTexture(128, 128, (g) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, 128, 128);
    g.filter = 'blur(9px)';
    g.fillStyle = '#fff';
    g.fillRect(18, 18, 92, 92);
  });
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

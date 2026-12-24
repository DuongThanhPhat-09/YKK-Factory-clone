import type { MachineDef, MachinePlacement } from '@twin/shared';
import * as THREE from 'three';
import { useLive } from '../../store/live';
import type { Part, V3 } from '../kit';
import { apartFromCloth, inOneDraw } from '../materials/solid';
import { castsShadow, isWeb, MATERIALS, WEB_SPEED } from '../materials/surfaces';
import { tintOf } from '../flow/goods';
import { advanceDrive, type Drive, driveOf, tempo } from './drive';
import {
  dialAngle,
  during,
  type KeyPose,
  keyPose,
  phaseOf,
  PRESS,
  pressStroke,
  shaftAngle,
  trackAt,
  turnAngle,
} from './motion';
import { advanceWatch, countRejects, passes, REJECT_UNIT, rejectedToday } from './quality';
import type { Flow, MachineModel, Motion, MovingPart } from './types';

const IDENTITY = new THREE.Matrix4();
const local = new THREE.Matrix4();
const world = new THREE.Matrix4();
const noRaycast = () => null;
const gaugeGeometry = new THREE.BoxGeometry(0.13, 1, 0.02).translate(0, 0.5, 0);
const gaugeMaterial = new THREE.MeshBasicMaterial({ color: '#e0589a', toneMapped: false });

/** Stable pseudo-random value in -0.5..0.5 for copy `i`. */
const spread = (i: number) => {
  const v = Math.sin((i + 1) * 12.9898) * 43758.5453;
  return v - Math.floor(v) - 0.5;
};

const offset: V3 = [0, 0, 0];
const key: KeyPose = { at: [0, 0, 0], angle: 0, show: true };
const color = new THREE.Color();
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0);
/** Radius, in metres, below which a moving part casts no shadow. */
const SMALL = 0.2;

/** Local matrix of a moving part at machine time `t`, `cycle` machine cycles into the job. */
export function poseMotion(
  out: THREE.Matrix4,
  at: V3,
  m: Motion,
  t: number,
  phase: number,
  cycle: number,
): void {
  let [x, y, z] = at;
  let angle = 0;
  switch (m.kind) {
    case 'spin':
      angle = shaftAngle(t, m.speed);
      break;
    case 'swing':
      angle = Math.sin(t * m.hz * Math.PI * 2 + (m.phase ?? 0) + phase) * m.amp;
      break;
    case 'slide': {
      const v = Math.sin(t * m.hz * Math.PI * 2 + (m.phase ?? 0) + phase) * m.amp;
      if (m.axis === 'x') x += v;
      else if (m.axis === 'y') y += v;
      else z += v;
      break;
    }
    case 'press': {
      const v = pressStroke(phaseOf(cycle)) * m.stroke;
      if (m.axis === 'x') x += v;
      else if (m.axis === 'y') y += v;
      else z += v;
      break;
    }
    case 'track':
      trackAt(m.keys, phaseOf(cycle), offset);
      out.makeTranslation(x + offset[0], y + offset[1], z + offset[2]);
      return;
    case 'dial':
      angle = dialAngle(cycle, m.steps);
      break;
    case 'turn':
      angle = turnAngle(cycle, m.turns, m.from, m.to);
      break;
    case 'keys':
      keyPose(m.keys, phaseOf(cycle / (m.period ?? 1)), key);
      if (!key.show) {
        out.copy(NOWHERE);
        return;
      }
      x += key.at[0];
      y += key.at[1];
      z += key.at[2];
      angle = key.angle;
      if (m.arm) {
        // the end of the arm, in the plane of rotation
        const [ax, ay, az] = m.arm.to;
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        x += m.axis === 'x' ? ax : m.axis === 'y' ? ax * c + az * s : ax * c - ay * s;
        y += m.axis === 'x' ? ay * c - az * s : m.axis === 'y' ? ay : ax * s + ay * c;
        z += m.axis === 'x' ? ay * s + az * c : m.axis === 'y' ? az * c - ax * s : az;
        angle *= m.arm.ratio;
      }
      break;
  }
  if (angle === 0) out.identity();
  else if (m.axis === 'x') out.makeRotationX(angle);
  else if (m.axis === 'y') out.makeRotationY(angle);
  else out.makeRotationZ(angle);
  out.setPosition(x, y, z);
}

/** Machine cycles drawn so far: they count on across jobs, so nothing jumps when one job follows another. */
export const machineCycles = (d: Pick<Drive, 'jobs' | 'work'>, model: Pick<MachineModel, 'cycles'>): number =>
  (d.jobs + d.work) * (model.cycles ? model.cycles * tempo() : 1);

/** Share of the present step that stepped material has moved. It moves while the tools are clear. */
export const stepOf = (cycle: number, feed: readonly [number, number] = [PRESS.feed, 1]): number =>
  during(phaseOf(cycle), feed[0], feed[1]);

/**
 * How far webs have moved, in the unit of the web shader: the distance over the speed the shader is written for.
 * Webs and belts of machines with a `step` only move with the stepped material, that far per cycle; the others run
 * with machine time.
 */
export function webScroll(
  time: number,
  cycle: number,
  step?: number,
  speed: number = WEB_SPEED.chain,
  feed?: readonly [number, number],
): number {
  if (!step) return time % 900;
  return (((Math.floor(cycle) + stepOf(cycle, feed)) * step) / speed) % 900;
}

/** Places the reject station has seen: machine cycles, or for a machine that runs continuously a fixed time each. */
export const rejectClock = (d: Pick<Drive, 'jobs' | 'work' | 'time'>, model: MachineModel): number =>
  model.slot ? d.time / model.slot : machineCycles(d, model);

interface FlowPath {
  flow: Flow;
  points: THREE.Vector3[];
  lengths: number[];
  total: number;
  meshes: THREE.InstancedMesh[];
}

/**
 * Every machine that shares one model on a floor, drawn with instancing: the number of draw calls depends on the
 * model, not on how many machines use it. Plain three.js, so that a frame costs no React work and no allocations.
 */
export class MachineBatch {
  readonly group = new THREE.Group();
  private readonly base: THREE.Matrix4[];
  private readonly drives: Drive[];
  private readonly stale: boolean[];
  private readonly fixed: THREE.InstancedMesh[];
  private readonly moving: { part: MovingPart; meshes: THREE.InstancedMesh[] }[];
  private readonly flows: FlowPath[];
  /** How far webs, and belts, have moved on each machine. */
  private readonly scroll: THREE.InstancedBufferAttribute;
  private readonly beltScroll: THREE.InstancedBufferAttribute;
  private readonly ownGeometry: THREE.BufferGeometry[] = [];
  private readonly gauge: THREE.InstancedMesh | null = null;
  private readonly sphere = new THREE.Sphere();
  private hasWeb = false;
  private gaugeTimer = 0;

  constructor(
    readonly defs: MachineDef[],
    readonly model: MachineModel,
  ) {
    const n = defs.length;
    this.group.name = defs[0]!.type;
    this.base = defs.map(() => new THREE.Matrix4());
    this.drives = defs.map((d) => driveOf(d.id));
    this.stale = defs.map(() => true);
    const scroll = () =>
      new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage);
    this.scroll = scroll();
    this.beltScroll = scroll();
    this.fixed = inOneDraw(model.fixed).map((p) => this.mesh(p, n, false));
    this.moving = model.moving.map((part) => ({
      part,
      // what takes the colour of its batch stays apart from what does not
      meshes: (part.tint ? apartFromCloth(part.parts) : inOneDraw(part.parts)).map((p) => {
        const mesh = this.mesh(p, n * part.at.length, true);
        if (part.tint && p.surface === 'fabric') mesh.setColorAt(0, color.set('#ffffff'));
        mesh.name = part.motion.kind;
        return mesh;
      }),
    }));
    this.flows = model.flows.map((flow) => {
      const points = flow.path.map((p) => new THREE.Vector3(...p));
      const lengths = points.slice(1).map((p, i) => p.distanceTo(points[i]!));
      return {
        flow,
        points,
        lengths,
        total: lengths.reduce((a, b) => a + b, 0),
        meshes: inOneDraw(flow.parts).map((p) => this.mesh(p, n * flow.count, true)),
      };
    });
    if (model.progress) {
      this.gauge = new THREE.InstancedMesh(gaugeGeometry, gaugeMaterial, n);
      this.add(this.gauge, true);
    }
  }

  private add(mesh: THREE.InstancedMesh, dynamic: boolean): void {
    mesh.raycast = noRaycast;
    mesh.frustumCulled = false; // the batch is culled as a whole
    if (dynamic) mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(mesh);
  }

  private mesh(p: Part, count: number, dynamic: boolean): THREE.InstancedMesh {
    let geometry = p.geometry;
    if (isWeb(p.surface) && !dynamic) {
      // Webs scroll with the machine, which takes one extra value per instance.
      geometry = p.geometry.clone();
      geometry.setAttribute('aScroll', p.surface === 'belt' ? this.beltScroll : this.scroll);
      this.ownGeometry.push(geometry);
      this.hasWeb = true;
    }
    const m = new THREE.InstancedMesh(geometry, MATERIALS[p.surface], count);
    // Small moving parts cast no shadow: it could hardly be seen, and would double the cost of drawing them.
    if (!p.geometry.boundingSphere) p.geometry.computeBoundingSphere();
    m.castShadow = castsShadow(p.surface) && !(dynamic && p.geometry.boundingSphere!.radius < SMALL);
    m.receiveShadow = p.surface !== 'glow';
    for (let i = 0; i < count; i++) m.setMatrixAt(i, IDENTITY);
    this.add(m, dynamic);
    return m;
  }

  /** Puts every machine where the layout says. */
  place(placements: Record<string, MachinePlacement>): void {
    const box = new THREE.Box3();
    this.defs.forEach((d, i) => {
      const p = placements[d.id] ?? d;
      const m = this.base[i]!;
      m.makeRotationY((-p.rotation * Math.PI) / 180).setPosition(p.x, 0, p.z);
      for (const mesh of this.fixed) mesh.setMatrixAt(i, m);
      box.expandByPoint(new THREE.Vector3(p.x, 0, p.z));
      this.stale[i] = true;
    });
    for (const mesh of this.fixed) mesh.instanceMatrix.needsUpdate = true;
    box.expandByScalar(6).getBoundingSphere(this.sphere);
    this.update(0, null, IDENTITY);
  }

  /** Advances every drive. Parts of machines that did not move, and machines out of view, are left alone. */
  update(dt: number, frustum: THREE.Frustum | null, parent: THREE.Matrix4): void {
    let inView = true;
    if (frustum) {
      sphere.copy(this.sphere).applyMatrix4(parent);
      inView = frustum.intersectsSphere(sphere);
      this.group.visible = inView;
    }
    let changed = false;
    for (let i = 0; i < this.defs.length; i++) {
      const moved = dt > 0 && advanceDrive(this.drives[i]!, this.defs[i]!.id, dt);
      if (this.model.rejects) this.watchRejects(i);
      if (!inView) {
        if (moved) this.stale[i] = true;
      } else if (moved || this.stale[i]) {
        this.stale[i] = false;
        this.pose(i);
        changed = true;
      }
    }
    if (changed) {
      for (const g of this.moving)
        for (const m of g.meshes) {
          m.instanceMatrix.needsUpdate = true;
          if (m.instanceColor) m.instanceColor.needsUpdate = true;
        }
      for (const g of this.flows) for (const m of g.meshes) m.instanceMatrix.needsUpdate = true;
      if (this.hasWeb) {
        this.scroll.needsUpdate = true;
        this.beltScroll.needsUpdate = true;
      }
    }
    this.gaugeTimer -= dt;
    if (this.gauge && (changed || this.gaugeTimer <= 0)) this.updateGauge();
  }

  /** Follows the simulation's count of rejects, and the goods that come past the reject station. */
  private watchRejects(i: number): void {
    const def = this.defs[i]!;
    const drive = this.drives[i]!;
    const m = useLive.getState().live?.machines[def.id];
    const unit = REJECT_UNIT[def.stageId];
    if (m && unit) countRejects(drive.rejects, rejectedToday(m), unit);
    advanceWatch(drive.rejects, Math.floor(rejectClock(drive, this.model)));
  }

  private updateGauge(): void {
    this.gaugeTimer = 0.4;
    const { pos, height } = this.model.progress!;
    const machines = useLive.getState().live?.machines;
    this.defs.forEach((d, i) => {
      const f = Math.min(1, Math.max(0.02, machines?.[d.id]?.batch ?? 0));
      local.makeScale(1, f * height, 1).setPosition(...pos);
      this.gauge!.setMatrixAt(i, world.multiplyMatrices(this.base[i]!, local));
    });
    this.gauge!.instanceMatrix.needsUpdate = true;
  }

  private pose(i: number): void {
    const base = this.base[i]!;
    const drive = this.drives[i]!;
    const t = drive.time;
    const cycle = machineCycles(drive, this.model);
    const { bits } = drive.rejects;
    const places = this.model.rejects ? rejectClock(drive, this.model) : cycle;
    const { feed } = this.model;
    const step = stepOf(cycle, feed);
    // Wrapped to keep shader precision on long runs.
    this.scroll.array[i] = webScroll(t, cycle, this.model.step, WEB_SPEED.chain, feed);
    this.beltScroll.array[i] = webScroll(t, cycle, this.model.belt, WEB_SPEED.belt, feed);
    for (const { part, meshes } of this.moving) {
      const n = part.at.length;
      const on = !part.gate || passes(part.gate, bits);
      if (part.tint)
        tintOf('DYED_TAPE', (phaseOf(cycle) < 0.5 ? drive.last : drive.batch) ?? '', null, color);
      for (let k = 0; k < n; k++) {
        if (part.material && !on) local.copy(NOWHERE);
        else
          poseMotion(
            local,
            part.at[k]!,
            part.motion,
            t * (1 + part.jitter * spread(k)),
            part.stagger * k,
            // A mechanism that is not meant this time stays at rest.
            part.gate ? (on ? places : 0) : cycle,
          );
        world.multiplyMatrices(base, local);
        for (const m of meshes) {
          m.setMatrixAt(i * n + k, world);
          if (m.instanceColor) m.setColorAt(i * n + k, color);
        }
      }
    }
    for (const f of this.flows) {
      const n = f.flow.count;
      for (let k = 0; k < n; k++) {
        const { stepped, marks } = f.flow;
        let d = stepped
          ? ((k + step) * f.total) / n
          : marks
            ? ((k + phaseOf(places)) * f.total) / n
            : (t * f.flow.speed + (k * f.total) / n) % f.total;
        const there = !marks || (d >= marks.from && ((bits >> k) & 1) === 1);
        let s = 0;
        while (s < f.lengths.length - 1 && d > f.lengths[s]!) d -= f.lengths[s++]!;
        const a = f.points[s]!;
        const b = f.points[s + 1]!;
        const u = d / f.lengths[s]!;
        if (there) {
          if (marks) local.makeRotationZ(Math.atan2(b.y - a.y, b.x - a.x));
          else local.identity();
          local.setPosition(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, a.z + (b.z - a.z) * u);
        } else local.copy(NOWHERE);
        world.multiplyMatrices(base, local);
        for (const m of f.meshes) m.setMatrixAt(i * n + k, world);
      }
    }
  }

  /** Distance from `eye` to the nearest point of the space these machines take up; 0 inside it. */
  distanceTo(eye: THREE.Vector3, parent: THREE.Matrix4): number {
    sphere.copy(this.sphere).applyMatrix4(parent);
    return Math.max(0, sphere.center.distanceTo(eye) - sphere.radius);
  }

  /** Stops drawing this batch. It is posed afresh when it is shown again. */
  hide(): void {
    this.group.visible = false;
    this.stale.fill(true);
  }

  /** Model geometry is cached and stays; only what this batch created is released. */
  dispose(): void {
    for (const o of this.group.children) if (o instanceof THREE.InstancedMesh) o.dispose();
    for (const g of this.ownGeometry) g.dispose();
  }
}
const sphere = new THREE.Sphere();

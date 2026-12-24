import { slotCount, type WarehouseDef, type WarehouseItemDef } from '@twin/shared';
import * as THREE from 'three';
import { inOneDraw } from '../materials/solid';
import { MATERIALS } from '../materials/surfaces';
import { noRaycast } from '../Parts';
import { unitLoad } from './loads';
import { slotPosition } from './slots';

const matrix = new THREE.Matrix4();
const spot = new THREE.Vector3();

/** Pallets nearer to the camera than this are drawn in detail. */
const NEAR_M = 9;
/** How far the camera moves before that is looked at again. */
const RESORT_M = 0.5;

/** Pallets of one item, in one draw call. Every one is at its natural size. */
class Pile {
  readonly mesh: THREE.InstancedMesh;
  private stored = 0;

  constructor(item: WarehouseItemDef, capacity: number, plain: boolean) {
    const [part] = inOneDraw(unitLoad(item, plain));
    this.mesh = new THREE.InstancedMesh(part!.geometry, MATERIALS[part!.surface], capacity);
    this.mesh.name = item.id;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.raycast = noRaycast;
    this.finish(null);
  }
  clear(): void {
    this.stored = 0;
  }
  add(x: number, y: number, z: number): void {
    this.mesh.setMatrixAt(this.stored++, matrix.makeTranslation(x, y, z));
  }
  /** Draws what is stored, and the pallet on the crane if it is one of these. */
  finish(load: readonly [number, number, number] | null): void {
    if (load) this.mesh.setMatrixAt(this.stored, matrix.makeTranslation(load[0], load[1], load[2]));
    const n = this.stored + (load ? 1 : 0);
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}

/**
 * What stands in the racks: one pallet for every place the simulation says is taken, and none besides. An empty place
 * stays empty, however many there are.
 */
export class RackStock {
  readonly group = new THREE.Group();
  readonly piles: Pile[];
  /** The same, for pallets that are too far away for their details to show. */
  readonly far: Pile[];
  private slots: readonly number[] | null = null;
  private taken = -1;
  private load = -1;
  /** Where the camera was when the pallets were last sorted into near and far. */
  private readonly eye = new THREE.Vector3(Infinity, 0, 0);

  /** Without `detail`, every pallet is drawn as if from afar. */
  constructor(
    private readonly w: WarehouseDef,
    private readonly detail = true,
  ) {
    // Every place, and the crane.
    const n = slotCount(w) + 1;
    this.piles = detail ? w.items.map((item) => new Pile(item, n, false)) : [];
    this.far = w.items.map((item) => new Pile(item, n, true));
    this.group.add(...[...this.piles, ...this.far].map((p) => p.mesh));
  }

  /**
   * The pallet the crane moves is drawn at `at`, so its place is empty until it has been put there. `eye` is where the
   * camera is, in the frame of the store.
   */
  show(
    slots: readonly number[],
    move: { slot: number; itemId: string | null } | null,
    at: readonly [number, number, number],
    eye: THREE.Vector3,
  ): void {
    const taken = move ? move.slot : -1;
    const load = move ? this.w.items.findIndex((i) => i.id === move.itemId) : -1;
    const went = this.detail && !(this.eye.distanceToSquared(eye) < RESORT_M ** 2);
    if (slots !== this.slots || taken !== this.taken || load !== this.load || went) {
      this.slots = slots;
      this.taken = taken;
      this.load = load;
      this.eye.copy(eye);
      for (const p of this.piles) p.clear();
      for (const p of this.far) p.clear();
      for (let i = 0; i < slots.length; i++) {
        const v = slots[i]!;
        if (i === taken || !this.far[v]) continue;
        const { x, y, z } = slotPosition(this.w, i);
        const near = this.detail && eye.distanceToSquared(spot.set(x, y + 0.5, z)) < NEAR_M ** 2;
        (near ? this.piles : this.far)[v]!.add(x, y, z);
      }
      // The pallet on the crane is always drawn in detail: it is what one looks at.
      const moved = this.detail ? this.piles : this.far;
      for (const list of [this.piles, this.far])
        list.forEach((p, i) => p.finish(list === moved && i === load ? at : null));
    } else if (load >= 0) (this.detail ? this.piles : this.far)[load]!.finish(at);
  }
  /** Pallets drawn of one item, with the one on the crane. */
  count(item: number): number {
    return (this.piles[item]?.mesh.count ?? 0) + this.far[item]!.mesh.count;
  }
  /** Pallets drawn altogether. */
  get drawn(): number {
    return this.far.reduce((n, _, i) => n + this.count(i), 0);
  }
  dispose(): void {
    for (const p of [...this.piles, ...this.far]) p.dispose();
  }
}

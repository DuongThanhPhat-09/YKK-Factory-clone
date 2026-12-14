import {
  BAY_PALLETS,
  containersFor,
  DOCK_SPOTS,
  type DockId,
  itemMaterial,
  itemProduct,
  PALLET_HANDLING_MIN,
  TRUCK_ARRIVE_MIN,
  TRUCK_BAYS,
  TRUCK_LEAVE_MIN,
  type TruckLive,
  truckPose,
  trucksClash,
  type TruckPose,
  WAREHOUSES,
  type WarehouseItemDef,
} from '../index';
import { newCrew } from './crew';
import type { FlowLedger } from './flow';
import { showTarget } from './show';
import type { EngineState, ShowRt, TruckRt } from './state';

const HANDLING_MIN = BAY_PALLETS * PALLET_HANDLING_MIN;
const EPS = 1e-6;
/** Two trucks on the road are compared this often, in minutes: every metre or two of the way. */
const LOOK_MIN = 0.05;

export const newShow = (): ShowRt => ({
  trucks: [],
  spots: {
    DOCK: Array<string | null>(DOCK_SPOTS).fill(null),
    RECV: Array<string | null>(DOCK_SPOTS).fill(null),
  },
  next: { DOCK: 0, RECV: 0 },
  truck: 1,
  crew: newCrew(),
});

const SUPPLIED: readonly (readonly [string, WarehouseItemDef])[] = WAREHOUSES.flatMap((w) =>
  w.items.flatMap((i) => (i.source.kind === 'supplier' ? [[w.id, i] as const] : [])),
);
export const suppliedItem = (id: string): WarehouseItemDef => SUPPLIED.find(([, i]) => i.id === id)![1];

/**
 * Trucks of the visual simulation. They bring raw material to Factory 1 and take finished goods from Factory 3, one bay
 * of pallets at a time. A pallet is always somewhere: in a truck, on its place at the dock, or on a vehicle.
 */
export class Yard {
  constructor(
    private readonly s: EngineState,
    private readonly flow: FlowLedger,
  ) {}

  private get y(): ShowRt {
    return this.s.show!;
  }

  // ---------------------------------------------------------------- places on the docks

  private put(dock: DockId, spot: number, batch: string): void {
    if (this.y.spots[dock][spot] !== null) throw new Error(`Place ${spot} of ${dock} is taken`);
    this.y.spots[dock][spot] = batch;
  }
  /** Keeps the next place at the shipping dock for a pallet. They are used in turn, so that bays fill up as a whole. */
  reserve(batch: string): number {
    const spot = this.y.next.DOCK;
    this.put('DOCK', spot, batch);
    this.y.next.DOCK = (spot + 1) % DOCK_SPOTS;
    return spot;
  }
  /** Whether there is a place at the shipping dock for another pallet. */
  get hasRoom(): boolean {
    return this.y.spots.DOCK[this.y.next.DOCK] === null;
  }
  private bay(dock: DockId, bay: number): (string | null)[] {
    return this.y.spots[dock].slice(bay * BAY_PALLETS, (bay + 1) * BAY_PALLETS);
  }

  // ---------------------------------------------------------------- trucks

  /** Returns the quantity shipped. */
  step(dt: number): number {
    const { trucks } = this.y;
    let shipped = 0;
    // All of them move first: whoever then sets off looks at where the others are now.
    for (const k of trucks) k.t += dt;
    for (const k of [...trucks]) {
      if (k.phase === 'ARRIVING' && k.t >= TRUCK_ARRIVE_MIN - EPS) this.enter(k, 'DOCKED');
      else if (k.phase === 'DOCKED') this.docked(k);
      else if (k.phase === 'HANDLING') this.handle(k);
      else if (k.phase === 'LEAVING' && k.t >= TRUCK_LEAVE_MIN - EPS) {
        for (const id of k.pallets) shipped += this.flow.ship(id);
        trucks.splice(trucks.indexOf(k), 1);
      }
    }
    // Pallets that forklifts have taken away leave their places free.
    this.y.spots.RECV.forEach((id, i) => {
      if (id && !this.flow.waitsOnDock(id)) this.y.spots.RECV[i] = null;
    });
    for (const dock of ['DOCK', 'RECV'] as const)
      for (let bay = 0; bay < TRUCK_BAYS; bay++)
        if (!trucks.some((k) => k.dock === dock && k.bay === bay && k.phase !== 'LEAVING'))
          this.call(dock, bay);
    return shipped;
  }

  private enter(k: TruckRt, phase: TruckRt['phase']): void {
    k.phase = phase;
    k.t = 0;
  }

  private docked(k: TruckRt): void {
    // Finished: off as soon as the road is clear.
    if (k.done) {
      this.leave(k);
      return;
    }
    if (k.dock === 'RECV') {
      this.enter(k, 'HANDLING');
      return;
    }
    const ids = this.bay('DOCK', k.bay);
    if (!ids.every((id) => id !== null && this.flow.standsOnDock(id))) return;
    k.pallets = ids as string[];
    for (const id of k.pallets) this.flow.onTruck(id);
    this.enter(k, 'HANDLING');
  }

  /** Moves the pallets one after the other. */
  private handle(k: TruckRt): void {
    const moved = Math.min(BAY_PALLETS, Math.floor(k.t / PALLET_HANDLING_MIN + EPS));
    const first = k.bay * BAY_PALLETS;
    if (k.dock === 'RECV')
      for (let n = k.moved; n < moved; n++) {
        // Last in, first out: those nearest the back of the truck go to the places furthest from it.
        const i = BAY_PALLETS - 1 - n;
        this.put('RECV', first + i, k.pallets[i]!);
        this.flow.unload(k.pallets[i]!, first + i);
      }
    k.moved = moved;
    if (k.t < HANDLING_MIN - EPS) return;
    k.done = true;
    if (k.dock === 'RECV') {
      k.pallets = [];
      this.y.next.RECV = (first + BAY_PALLETS) % DOCK_SPOTS;
    } else this.y.spots.DOCK.fill(null, first, first + BAY_PALLETS);
    this.enter(k, 'DOCKED');
  }

  private leave(k: TruckRt): void {
    if (this.free(k.dock, k.bay, 'LEAVING', TRUCK_LEAVE_MIN, k)) this.enter(k, 'LEAVING');
  }

  /** Sends for a truck, if there is something for it to do and the road is clear. */
  private call(dock: DockId, bay: number): void {
    const load = dock === 'RECV' ? this.orders(bay) : [];
    if (!load || !this.free(dock, bay, 'ARRIVING', TRUCK_ARRIVE_MIN)) return;
    this.y.trucks.push({
      id: `TRUCK-${String(this.y.truck++).padStart(4, '0')}`,
      dock,
      bay,
      phase: 'ARRIVING',
      t: 0,
      moved: 0,
      pallets: load.map((item) => this.flow.supply(item)),
    });
  }

  /** What to order for a truck: a full load, of what is furthest below its aim. Null if there is no need yet. */
  private orders(bay: number): WarehouseItemDef[] | null {
    // One supplier truck at a time, for a bay that is empty, and the bays in turn.
    if (bay !== Math.floor(this.y.next.RECV / BAY_PALLETS)) return null;
    if (this.bay('RECV', bay).some((id) => id !== null)) return null;
    if (this.y.trucks.some((k) => k.dock === 'RECV' && k.phase !== 'LEAVING')) return null;
    const on = this.flow.supplyOnTheWay();
    const missing = SUPPLIED.map(([w, item]) => {
      const rt = this.s.warehouses[w]!;
      const have =
        rt.slots.filter((x) => x?.item === item.id).length +
        (rt.receiving[item.id] ?? 0) +
        (rt.current?.itemId === item.id && rt.current.direction === 'INBOUND' ? 1 : 0) +
        (on[item.id] ?? 0);
      const aim = showTarget(item.id, this.s.t + TRUCK_ARRIVE_MIN + HANDLING_MIN);
      return { item, aim, gap: aim - have };
    });
    if (missing.reduce((n, x) => n + x.gap, 0) < BAY_PALLETS) return null;
    const load: WarehouseItemDef[] = [];
    while (load.length < BAY_PALLETS) {
      const worst = missing.reduce((a, b) => (b.gap / b.aim > a.gap / a.aim ? b : a));
      load.push(worst.item);
      worst.gap -= 1;
    }
    return load;
  }

  // ---------------------------------------------------------------- on the road

  private poseAt(k: TruckRt, later: number): TruckPose {
    const total = k.phase === 'ARRIVING' ? TRUCK_ARRIVE_MIN : TRUCK_LEAVE_MIN;
    if (k.phase !== 'ARRIVING' && k.phase !== 'LEAVING') return truckPose(k.dock, k.bay, 'DOCKED', 1);
    return truckPose(k.dock, k.bay, k.phase, (k.t + later) / total);
  }

  /** Whether a movement that starts now keeps clear of every other truck. */
  private free(
    dock: DockId,
    bay: number,
    phase: 'ARRIVING' | 'LEAVING',
    min: number,
    self?: TruckRt,
  ): boolean {
    const others = this.y.trucks.filter((k) => k !== self);
    if (others.length === 0) return true;
    for (let t = 0; t <= min + EPS; t += LOOK_MIN) {
      const pose = truckPose(dock, bay, phase, t / min);
      for (const k of others) {
        if (k.phase === 'LEAVING' && k.t + t > TRUCK_LEAVE_MIN) continue;
        if (trucksClash(pose, this.poseAt(k, t))) return false;
      }
    }
    return true;
  }

  // ---------------------------------------------------------------- read model

  live(): TruckLive[] {
    return this.y.trucks.map((k) => ({
      id: k.id,
      dock: k.dock,
      bay: k.bay,
      phase: k.phase,
      progress:
        k.phase === 'DOCKED'
          ? 1
          : k.t /
            (k.phase === 'ARRIVING'
              ? TRUCK_ARRIVE_MIN
              : k.phase === 'LEAVING'
                ? TRUCK_LEAVE_MIN
                : HANDLING_MIN),
      pallets: k.pallets.map((id) => {
        const b = this.flow.get(id);
        return {
          batchId: id,
          material: b.mat,
          product: b.prod,
          containers: containersFor(b.mat, b.qty),
        };
      }),
    }));
  }
}

export const materialOf = (item: WarehouseItemDef) => ({
  mat: itemMaterial(item),
  prod: itemProduct(item),
  unit: item.unit,
});

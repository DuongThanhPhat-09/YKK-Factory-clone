import {
  BATCH_QTY,
  type BatchStatus,
  isHalted,
  bufferById,
  bufferMaterial,
  bufferProduct,
  BUFFERS,
  bufferUsers,
  type FlowEventType,
  INSPECTION_STAGES,
  inputFor,
  itemMaterial,
  itemProduct,
  type MachineDef,
  machineById,
  MIN_BATCH,
  type Recipe,
  roundQty,
  simTimeToIso,
  type StageDef,
  transportMode,
  transportPlan,
  WAREHOUSES,
  type WarehouseItemDef,
} from '../index';
import { hashString, nextRandom } from './rng';
import { Fleet, newFleet, newDoors, newLifts, newTrips } from './fleet';
import { materialOf, suppliedItem, Yard } from './yard';
import { Crew } from './crew';
import {
  type BatchRt,
  type EngineEvents,
  type EngineState,
  type FlowRt,
  type JobRt,
  TICK_MIN,
  type TransportRt,
} from './state';

const EPS = 1e-6;
/** Rejected goods stay visible this long before they are cleared away. */
const REJECT_SHOWN_MIN = 20;
const TRUCK_PALLETS = 4;
export const TRUCK_MIN = 8;
const IO_BUCKETS = 4;
const QUALITY_BUCKETS = 12;
const LEAD_SAMPLES = 20;
const RECENT_EVENTS = 24;

export { TRUCK_PALLETS };

export const newFlow = (): FlowRt => ({
  seq: { batch: 1, job: 1, transport: 1, event: 1 },
  batches: {},
  lots: Object.fromEntries(BUFFERS.map((b) => [b.id, []])),
  jobs: {},
  transports: [],
  vehicles: newFleet(),
  lifts: newLifts(),
  doors: newDoors(),
  clock: 0,
  jam: {},
  dock: {},
  truck: { loaded: [], left: null },
  waiting: {},
  made: {},
  io: Object.fromEntries(BUFFERS.map((b) => [b.id, { cur: [0, 0], win: [] }])),
  inspected: { cur: [0, 0], win: [] },
  jobMin: {},
  lead: [],
  rejects: [],
  recent: [],
});

type NewBatch = Pick<BatchRt, 'mat' | 'prod' | 'unit' | 'qty' | 'status'> & Partial<BatchRt>;
interface Taken {
  batch: BatchRt;
  qty: number;
}

/**
 * Batches, jobs and transports. The only code that changes buffer levels: the level of a buffer is always the sum
 * of the batches in it.
 */
export class FlowLedger {
  /** Detailed rows (events, jobs, transports) before this minute are not recorded. */
  logFrom = 0;
  /** Minutes in one step of the engine. */
  tickMin = TICK_MIN;
  readonly fleet: Fleet;
  readonly yard: Yard;
  /** People on foot. Only in the visual simulation. */
  readonly crew: Crew | null;

  constructor(
    private readonly s: EngineState,
    private readonly events: () => EngineEvents,
    /** False for what-if copies, whose events nobody reads. */
    private readonly record: boolean,
  ) {
    this.fleet = new Fleet(s, this, record);
    this.yard = new Yard(s, this);
    this.crew = s.show ? new Crew(s.show.crew, s.flow, this.fleet) : null;
  }

  get f(): FlowRt {
    return this.s.flow;
  }

  // ---------------------------------------------------------------- set-up

  /** Gives a batch identity to stock that has none: a new plant, or a snapshot from before batches existed. */
  adoptStock(): void {
    const s = this.s;
    for (const b of BUFFERS) {
      const level = s.buffers[b.id]!;
      s.buffers[b.id] = 0;
      const users = bufferUsers.get(b.id)!;
      const lot = roundQty(level / users.length, b.unit, 'floor');
      for (const at of users) {
        if (lot <= 0) continue;
        this.store(b.id, this.create({ ...this.kindOf(b.id), qty: lot, status: 'WAITING', at }));
      }
    }
    for (const w of WAREHOUSES) {
      const rt = s.warehouses[w.id]!;
      const pallet = (item: WarehouseItemDef, qty: number, patch: Partial<BatchRt>) =>
        this.create({ ...this.itemKind(item), qty, status: 'IN_STORAGE', at: w.machineId, ...patch }).id;
      rt.slots.forEach((x, slot) => {
        if (!x) return;
        const item = w.items.find((i) => i.id === x.item)!;
        x.batch = pallet(item, x.qty, { slot });
      });
      if (rt.current) {
        const item = w.items.find((i) => i.id === rt.current!.itemId)!;
        rt.current.batch = pallet(item, rt.current.qty, { status: 'IN_TRANSIT' });
      }
      for (const item of w.items) {
        const n = rt.receiving[item.id] ?? 0;
        for (let i = 0; i < n; i++) this.receive(w.machineId, item);
      }
    }
  }

  /** Snapshots from before there were vehicles: puts them in their bays, and loads already under way wait for one. */
  adoptTransports(): void {
    const f = this.f as Partial<FlowRt> & FlowRt;
    f.vehicles ??= newFleet();
    f.lifts ??= newLifts();
    for (const tr of f.transports) {
      if ((tr as Partial<TransportRt>).trips) continue;
      const b = this.get(tr.batch);
      tr.mode = transportMode(tr.from, tr.to);
      tr.total = tr.left = transportPlan(tr.from, tr.to).minutes;
      tr.held = false;
      tr.note = tr.retry = null;
      tr.trips = newTrips(tr, b.mat, b.qty);
      if (b.status === 'BLOCKED') this.move(b, 'IN_TRANSIT');
    }
    this.fleet.adopt();
  }

  private kindOf(buffer: string) {
    return {
      mat: bufferMaterial.get(buffer)!,
      prod: bufferProduct(buffer),
      unit: bufferById.get(buffer)!.unit,
      buf: buffer,
    };
  }

  private itemKind(item: WarehouseItemDef) {
    return { mat: itemMaterial(item), prod: itemProduct(item), unit: item.unit };
  }

  // ---------------------------------------------------------------- batches

  get(id: string): BatchRt {
    const b = this.f.batches[id];
    if (!b) throw new Error(`Batch ${id} is not active`);
    return b;
  }

  private create(x: NewBatch, parents: { batch: string; qty: number }[] = []): BatchRt {
    const t = this.s.t;
    const year = simTimeToIso(t).slice(0, 4);
    const batch: BatchRt = {
      id: `BATCH-${year}-${String(this.f.seq.batch++).padStart(6, '0')}`,
      held: 0,
      qty0: x.qty,
      rejected: 0,
      at: null,
      dest: null,
      buf: null,
      slot: null,
      stage: null,
      created: t,
      updated: t,
      born: t,
      ...x,
    };
    this.f.batches[batch.id] = batch;
    this.touch(batch);
    if (this.record)
      for (const p of parents)
        this.events().links.push({
          parentId: p.batch,
          childId: batch.id,
          quantity: p.qty,
          simMinute: t,
        });
    return batch;
  }

  /** Marks a batch for saving. */
  touch(batch: BatchRt): void {
    batch.updated = this.s.t;
    if (this.record) this.events().batches.set(batch.id, { ...batch });
  }

  private move(batch: BatchRt, status: BatchStatus, patch: Partial<BatchRt> = {}): void {
    Object.assign(batch, patch, { status });
    this.touch(batch);
  }

  /** Ends a batch. Its record stays in the database, at the place where it was last seen. */
  private retire(batch: BatchRt, status: 'COMPLETED' | 'REJECTED' = 'COMPLETED'): void {
    this.move(batch, status, { dest: null });
    delete this.f.batches[batch.id];
  }

  private retireIfEmpty(batch: BatchRt): void {
    if (batch.qty <= EPS && batch.held <= EPS) {
      batch.qty = 0;
      batch.held = 0;
      this.retire(batch);
    }
  }

  // ---------------------------------------------------------------- events

  log(
    type: FlowEventType,
    x: {
      machineId?: string | null;
      batch?: BatchRt | null;
      qty?: number;
      related?: string[];
      note?: string;
    } = {},
  ): void {
    const e = {
      id: `EV-${String(this.f.seq.event++).padStart(7, '0')}`,
      simMinute: this.s.t,
      type,
      machineId: x.machineId ?? null,
      batchId: x.batch?.id ?? null,
      quantity: x.qty ?? x.batch?.qty ?? null,
      unit: x.batch?.unit ?? null,
      related: x.related ?? [],
      note: x.note ?? null,
    };
    this.f.recent.unshift(e);
    if (this.f.recent.length > RECENT_EVENTS) this.f.recent.length = RECENT_EVENTS;
    if (this.record && this.s.t >= this.logFrom) this.events().flow.push(e);
  }

  // ---------------------------------------------------------------- buffers

  level = (buffer: string): number => this.s.buffers[buffer]!;

  private refresh(buffer: string): void {
    const lots = this.f.lots[buffer]!;
    this.s.buffers[buffer] = lots.reduce((n, id) => n + this.f.batches[id]!.qty, 0);
  }

  private store(buffer: string, batch: BatchRt): void {
    batch.buf = buffer;
    this.f.lots[buffer]!.push(batch.id);
    this.f.io[buffer]!.cur[0] += batch.qty;
    this.refresh(buffer);
  }

  /** Quantity on its way into a buffer: being made, or being moved. */
  pending(buffer: string): number {
    let n = 0;
    for (const j of Object.values(this.f.jobs)) {
      const out = this.f.batches[j.out]!;
      if (out.buf === buffer) n += out.qty;
    }
    return n + this.inTransit(buffer);
  }

  inTransit(buffer: string): number {
    let n = 0;
    for (const t of this.f.transports) {
      const b = this.f.batches[t.batch]!;
      if (b.buf === buffer) n += b.qty;
    }
    return n;
  }

  room(buffer: string): number {
    return Math.max(0, bufferById.get(buffer)!.capacity - this.level(buffer) - this.pending(buffer));
  }

  /**
   * Takes stock out of a buffer, oldest batch first, starting with the batches that wait at this machine. Fails
   * as a whole when there is not enough, so stock never becomes negative.
   */
  private take(buffer: string, qty: number, machineId: string): Taken[] {
    if (this.level(buffer) < qty - EPS)
      throw new Error(`Not enough ${buffer}: ${this.level(buffer)} < ${qty}`);
    const lots = this.f.lots[buffer]!.map((id) => this.f.batches[id]!);
    const order = [...lots.filter((b) => b.at === machineId), ...lots.filter((b) => b.at !== machineId)];
    const out: Taken[] = [];
    let left = qty;
    for (const batch of order) {
      if (left <= EPS) break;
      const q = batch.qty - left <= EPS ? batch.qty : left;
      batch.qty -= q;
      left -= q;
      out.push({ batch, qty: q });
    }
    this.f.lots[buffer] = this.f.lots[buffer]!.filter((id) => this.f.batches[id]!.qty > EPS);
    this.f.io[buffer]!.cur[1] += qty;
    this.refresh(buffer);
    return out;
  }

  /**
   * The machine at which a batch should wait: one in working order with the least stock in front of it. A machine on
   * the same floor is preferred, to spare the lift, unless it is well ahead.
   */
  private consumer(buffer: string, from: string, qty: number): string {
    const users = bufferUsers.get(buffer)!;
    const queued = new Map(users.map((id) => [id, 0]));
    const add = (id: string | null, q: number) => {
      if (id && queued.has(id)) queued.set(id, queued.get(id)! + q);
    };
    for (const id of this.f.lots[buffer]!) add(this.f.batches[id]!.at, this.f.batches[id]!.qty);
    for (const t of this.f.transports) {
      const b = this.f.batches[t.batch]!;
      if (b.buf === buffer) add(t.to, b.qty);
    }
    const down = (id: string) => ['FAULT', 'MAINTENANCE', 'OFFLINE'].includes(this.s.machines[id]!.status);
    const able = users.filter((id) => !down(id));
    const floor = machineById.get(from)!.floorId;
    const cost = (id: string) => queued.get(id)! + (machineById.get(id)!.floorId === floor ? 0 : qty * 1.5);
    return (able.length > 0 ? able : users).reduce((a, b) => (cost(b) < cost(a) ? b : a));
  }

  // ---------------------------------------------------------------- jobs

  job(machineId: string): JobRt | undefined {
    return this.f.jobs[machineId];
  }

  /** Output quantity the available inputs allow. */
  inputLimit(r: Recipe): number {
    return Math.min(...r.inputs.map((i) => this.level(i.buffer) / i.perUnit));
  }

  /** Size of the job a machine could start now, or 0. */
  private startable(stage: StageDef, r: Recipe): number {
    const nominal = BATCH_QTY[stage.id]!;
    const unit = bufferById.get(r.output)!.unit;
    const limit = this.inputLimit(r);
    if (limit < nominal * MIN_BATCH) return 0;
    const q = roundQty(Math.min(nominal, limit, this.room(r.output)), unit, 'floor');
    return q >= nominal * MIN_BATCH ? q : 0;
  }

  starved(stage: StageDef): boolean {
    return stage.recipes.every((r) => this.inputLimit(r) < BATCH_QTY[stage.id]! * MIN_BATCH);
  }

  /** Reserves inputs and starts a job, if inputs and output space allow. */
  startJob(def: MachineDef, stage: StageDef): JobRt | null {
    let pick = -1;
    let qty = 0;
    let lag = Infinity;
    stage.recipes.forEach((r, i) => {
      const q = this.startable(stage, r);
      if (q <= 0) return;
      const done = (this.f.made[`${stage.id}:${i}`] ?? 0) / r.weight;
      if (done < lag) {
        lag = done;
        pick = i;
        qty = q;
      }
    });
    if (pick < 0) return null;
    const r = stage.recipes[pick]!;

    const inputs: JobRt['inputs'] = [];
    let born = 0;
    for (const line of r.inputs) {
      const need = inputFor(r, line.buffer, qty);
      let age = 0;
      for (const { batch, qty: q } of this.take(line.buffer, need, def.id)) {
        batch.held += q;
        age += batch.born * (q / need);
        inputs.push({ batch: batch.id, mat: batch.mat, unit: batch.unit, qty: q });
        if (batch.qty <= EPS) this.move(batch, 'PROCESSING', { at: def.id, buf: null });
        else this.touch(batch);
        this.log('MATERIAL_RESERVED', { machineId: def.id, batch, qty: q });
      }
      born += age / r.inputs.length;
    }

    const out = this.create(
      { ...this.kindOf(r.output), qty, status: 'PROCESSING', at: def.id, stage: stage.id, born },
      inputs,
    );
    const job: JobRt = {
      id: `JOB-${String(this.f.seq.job++).padStart(6, '0')}`,
      recipe: pick,
      qty,
      done: 0,
      rejected: 0,
      qf: 0,
      out: out.id,
      inputs,
      started: this.s.t,
    };
    // Quality varies from job to job. The seed and the job decide it, so a run can be repeated.
    job.qf = 0.4 + 1.2 * nextRandom(hashString(job.id, this.s.seed)).value;
    this.f.jobs[def.id] = job;
    delete this.f.waiting[def.id];

    const key = `${stage.id}:${pick}`;
    this.f.made[key] = (this.f.made[key] ?? 0) + qty;
    // A product that could not run for a while gets no more than a few batches of catching up.
    if (stage.recipes.length > 1) {
      const most = Math.max(
        ...stage.recipes.map((x, i) => (this.f.made[`${stage.id}:${i}`] ?? 0) / x.weight),
      );
      stage.recipes.forEach((x, i) => {
        const k = `${stage.id}:${i}`;
        this.f.made[k] = Math.max(this.f.made[k] ?? 0, (most - BATCH_QTY[stage.id]! * 12) * x.weight);
      });
    }
    this.log('PROCESS_STARTED', { machineId: def.id, batch: out, related: inputs.map((i) => i.batch) });
    this.saveJob(def, stage, job, 'PROCESSING', qty);
    return job;
  }

  private saveJob(
    def: MachineDef,
    stage: StageDef,
    job: JobRt,
    status: 'PROCESSING' | 'COMPLETED',
    good: number,
  ): void {
    if (!this.record || this.s.t < this.logFrom) return;
    this.events().jobs.set(job.id, {
      id: job.id,
      machineId: def.id,
      stageId: stage.id,
      batchId: job.out,
      status,
      quantity: job.qty,
      good,
      rejected: job.qty - good,
      startMinute: job.started,
      endMinute: status === 'COMPLETED' ? this.s.t : null,
    });
  }

  /** Uses up the reserved inputs, turns the job into a finished batch and sends it to the next place. */
  finishJob(def: MachineDef, stage: StageDef): void {
    const job = this.f.jobs[def.id];
    if (!job) throw new Error(`${def.id} has no job`);
    delete this.f.jobs[def.id];
    const out = this.get(job.out);
    const rejected = Math.min(job.qty, roundQty(job.rejected, out.unit));
    const good = job.qty - rejected;

    for (const i of job.inputs) {
      const batch = this.get(i.batch);
      batch.held -= i.qty;
      this.log('MATERIAL_CONSUMED', { machineId: def.id, batch, qty: i.qty, related: [out.id] });
      this.retireIfEmpty(batch);
    }
    out.qty = good;
    out.qty0 = good;
    out.rejected = rejected;
    this.log('PROCESS_COMPLETED', {
      machineId: def.id,
      batch: out,
      qty: job.qty,
      related: job.inputs.map((i) => i.batch),
    });
    this.log('MATERIAL_PRODUCED', { machineId: def.id, batch: out });
    this.saveJob(def, stage, job, 'COMPLETED', good);

    const time = (this.f.jobMin[def.departmentId] ??= [0, 0]);
    time[0] += this.s.t - job.started;
    time[1]++;
    if (INSPECTION_STAGES.includes(stage.id)) this.inspect(def, stage, job, out, rejected);

    if (good <= EPS) {
      this.retire(out, 'REJECTED');
      return;
    }
    this.send(out, def.id, this.consumer(out.buf!, def.id, good));
  }

  private inspect(def: MachineDef, stage: StageDef, job: JobRt, out: BatchRt, rejected: number): void {
    this.f.inspected.cur[0] += 1;
    this.f.inspected.cur[1] += rejected / job.qty;
    if (this.record && this.s.t >= this.logFrom)
      this.events().quality.push({
        batchId: out.id,
        machineId: def.id,
        simMinute: this.s.t,
        inspected: job.qty,
        good: job.qty - rejected,
        rejected,
        defectRate: rejected / job.qty,
      });
    if (rejected <= 0) return;
    const bad = this.create(
      {
        mat: out.mat,
        prod: out.prod,
        unit: out.unit,
        qty: rejected,
        status: 'REJECTED',
        at: def.id,
        stage: stage.id,
        born: out.born,
      },
      job.inputs.map((i) => ({ batch: i.batch, qty: (i.qty * rejected) / job.qty })),
    );
    this.f.rejects.push({ id: bad.id, until: this.s.t + REJECT_SHOWN_MIN });
    this.log('QUALITY_REJECTED', { machineId: def.id, batch: bad, related: [out.id] });
  }

  // ---------------------------------------------------------------- transport

  private send(batch: BatchRt, from: string, to: string): TransportRt {
    const { mode, minutes } = transportPlan(from, to);
    const tr: TransportRt = {
      id: `TR-${String(this.f.seq.transport++).padStart(6, '0')}`,
      batch: batch.id,
      from,
      to,
      mode,
      total: minutes,
      left: minutes,
      held: false,
      started: this.s.t,
      trips: newTrips({ mode }, batch.mat, batch.qty),
      note: null,
      retry: null,
    };
    this.f.transports.push(tr);
    this.move(batch, 'IN_TRANSIT', { at: from, dest: to, slot: null });
    this.log('TRANSPORT_STARTED', { machineId: from, batch, note: `to ${to}` });
    this.saveTransport(tr, batch, null);
    return tr;
  }

  private saveTransport(tr: TransportRt, batch: BatchRt, end: number | null): void {
    if (!this.record || this.s.t < this.logFrom) return;
    this.events().transports.set(tr.id, {
      id: tr.id,
      batchId: batch.id,
      quantity: batch.qty,
      fromId: tr.from,
      toId: tr.to,
      mode: tr.mode,
      startMinute: tr.started,
      endMinute: end,
    });
  }

  /** Share of normal speed at which transports move. */
  transportPace(): number {
    return this.s.mods.reduce((p, m) => (m.kind === 'transport' ? p * m.factor : p), 1);
  }

  moveTransports(dt: number): void {
    for (const tr of [...this.f.transports]) this.deliver(tr.id);
    this.fleet.step(dt, this.transportPace());
    const truck = this.f.truck;
    if (truck.left !== null) {
      truck.left = Math.max(0, truck.left - dt);
      if (truck.left <= EPS) truck.left = null;
    }
    this.f.rejects = this.f.rejects.filter((r) => {
      if (r.until > this.s.t) return true;
      this.retire(this.get(r.id), 'REJECTED');
      return false;
    });
  }

  /** Records why a transport cannot go on, or with null that it can. */
  blockTransport(tr: TransportRt, note: string | null): void {
    if (tr.note === note) return;
    tr.note = note;
    const batch = this.get(tr.batch);
    if (note) {
      this.move(batch, 'BLOCKED');
      this.log('TRANSPORT_BLOCKED', { machineId: tr.from, batch, note });
    } else if (!tr.held) this.move(batch, 'IN_TRANSIT');
  }

  /** Whether the destination has room for the batch. If not, the batch is held outside. */
  accepts(tr: TransportRt): boolean {
    const batch = this.get(tr.batch);
    // Only goods for a production line have a stock of limited size.
    if (batch.buf === null) return true;
    const buffer = batch.buf;
    const full = this.level(buffer) + batch.qty > bufferById.get(buffer)!.capacity + EPS;
    if (full !== tr.held) {
      tr.held = full;
      this.move(batch, full || tr.note ? 'BLOCKED' : 'IN_TRANSIT');
    }
    return !full;
  }

  /** Hands over a batch once all of it has arrived. Does nothing if that was already done. */
  deliver(id: string): void {
    const tr = this.f.transports.find((x) => x.id === id);
    if (!tr || tr.trips.some((x) => x.state !== 'DONE') || !this.accepts(tr)) return;
    const batch = this.get(tr.batch);
    this.f.transports = this.f.transports.filter((x) => x !== tr);
    this.saveTransport(tr, batch, this.s.t);
    this.log('TRANSPORT_COMPLETED', {
      machineId: tr.to === 'DOCK' ? tr.from : tr.to,
      batch,
      note: `from ${tr.from}`,
    });
    if (tr.to === 'DOCK') {
      this.move(batch, 'WAITING', { dest: 'DOCK' });
      if (!this.s.show) this.f.truck.loaded.push(batch.id);
      return;
    }
    if (tr.from === 'RECV') {
      this.move(batch, 'WAITING', { at: tr.to, dest: null, slot: null });
      const rt = this.s.warehouses[machineById.get(tr.to)!.departmentId]!;
      rt.receiving[batch.item!] = (rt.receiving[batch.item!] ?? 0) + 1;
      (this.f.dock[batch.item!] ??= []).push(batch.id);
      return;
    }
    this.move(batch, 'WAITING', { at: tr.to, dest: null });
    this.store(batch.buf!, batch);
  }

  /** Sends the shipping truck off when it is full. Returns the quantity that left. */
  dispatchTruck(): number {
    const truck = this.f.truck;
    if (truck.left !== null || truck.loaded.length < TRUCK_PALLETS) return 0;
    const ids = truck.loaded.splice(0, TRUCK_PALLETS);
    truck.left = TRUCK_MIN;
    let qty = 0;
    for (const id of ids) {
      const batch = this.get(id);
      qty += batch.qty;
      this.log('TRANSPORT_STARTED', { machineId: batch.at, batch, note: 'shipped' });
      this.retire(batch);
    }
    return qty;
  }

  // ---------------------------------------------------------------- road trucks (visual simulation)

  /** A pallet that a supplier sends. It is on a truck until that has been unloaded. */
  supply(item: WarehouseItemDef): string {
    const batch = this.create({
      ...materialOf(item),
      qty: item.palletQty,
      status: 'IN_TRANSIT',
      dest: 'RECV',
      item: item.id,
    });
    this.log('MATERIAL_RECEIVED', { batch, note: item.name });
    return batch.id;
  }

  /** A pallet has been taken off a truck and waits for a forklift. */
  unload(id: string, spot: number): void {
    const batch = this.get(id);
    const store = WAREHOUSES.find((w) => w.items.includes(suppliedItem(batch.item!)))!;
    this.send(batch, 'RECV', store.machineId);
    batch.slot = spot;
  }

  /** Whether all or some of a pallet is still on its place at the receiving dock. */
  waitsOnDock(id: string): boolean {
    const tr = this.f.transports.find((t) => t.batch === id);
    return tr !== undefined && tr.from === 'RECV' && this.fleet.custody(tr).source > 0;
  }
  /** Whether a pallet stands at the shipping dock, put down before this step: the forklift has let go of it. */
  standsOnDock(id: string): boolean {
    const batch = this.get(id);
    return batch.status === 'WAITING' && batch.dest === 'DOCK' && batch.updated < this.s.t;
  }
  onTruck(id: string): void {
    this.move(this.get(id), 'IN_TRANSIT', { dest: 'DOCK', slot: null });
  }
  /** A truck has left the site with a pallet. Returns the quantity. */
  ship(id: string): number {
    const batch = this.get(id);
    const { qty } = batch;
    this.log('TRANSPORT_STARTED', { machineId: batch.at, batch, note: 'shipped' });
    this.retire(batch);
    return qty;
  }

  /** Pallets that are on their way to a store, by item. */
  supplyOnTheWay(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const b of Object.values(this.f.batches))
      if (b.item && b.dest !== null) out[b.item] = (out[b.item] ?? 0) + 1;
    return out;
  }

  // ---------------------------------------------------------------- warehouses

  /** A raw material pallet arrives from the supplier. */
  receive(machineId: string, item: WarehouseItemDef): void {
    const batch = this.create({
      ...this.itemKind(item),
      qty: item.palletQty,
      status: 'WAITING',
      at: machineId,
    });
    (this.f.dock[item.id] ??= []).push(batch.id);
    this.log('MATERIAL_RECEIVED', { machineId, batch, note: item.name });
  }

  /** Picks up the pallet a crane is about to store. Loose stock is gathered into a new pallet. */
  pickInbound(machineId: string, item: WarehouseItemDef, slot: number): string {
    if (item.source.kind === 'supplier') {
      const id = this.f.dock[item.id]!.shift()!;
      this.move(this.get(id), 'IN_TRANSIT', { slot });
      return id;
    }
    const taken = this.take(item.source.buffer, item.palletQty, machineId);
    const pallet = this.create(
      {
        ...this.itemKind(item),
        qty: item.palletQty,
        status: 'IN_TRANSIT',
        at: machineId,
        slot,
        stage: taken[0]!.batch.stage,
        born: taken.reduce((n, x) => n + (x.batch.born * x.qty) / item.palletQty, 0),
      },
      taken.map((x) => ({ batch: x.batch.id, qty: x.qty })),
    );
    for (const { batch } of taken) {
      this.touch(batch);
      this.retireIfEmpty(batch);
    }
    this.log('TRANSPORT_STARTED', {
      machineId,
      batch: pallet,
      related: taken.map((x) => x.batch.id),
      note: 'to storage',
    });
    if (item.sink.kind === 'shipping') {
      this.f.lead.push(this.s.t - pallet.born);
      if (this.f.lead.length > LEAD_SAMPLES) this.f.lead.shift();
    }
    return pallet.id;
  }

  stored(id: string, machineId: string, slot: number): void {
    const batch = this.get(id);
    this.move(batch, 'IN_STORAGE', { slot });
    this.log('TRANSPORT_COMPLETED', { machineId, batch, note: 'stored' });
  }

  pickOutbound(id: string): void {
    this.move(this.get(id), 'IN_TRANSIT');
  }

  /** A pallet leaves storage for the line that needs it, or for the dock. */
  release(id: string, machineId: string, item: WarehouseItemDef): void {
    const batch = this.get(id);
    if (item.source.kind === 'supplier') batch.born = this.s.t;
    if (item.sink.kind === 'buffer') {
      batch.buf = item.sink.buffer;
      this.send(batch, machineId, this.consumer(item.sink.buffer, machineId, batch.qty));
    } else {
      const spot = this.s.show ? this.yard.reserve(id) : null;
      this.send(batch, machineId, 'DOCK');
      batch.slot = spot;
    }
  }

  /** Stock taken away by a scenario. */
  remove(id: string): void {
    const batch = this.f.batches[id];
    if (!batch) return;
    batch.qty = 0;
    this.retire(batch);
  }

  // ---------------------------------------------------------------- book-keeping

  /** Marks the output of stopped machines as blocked, and back. */
  updateJobStatus(): void {
    for (const [id, job] of Object.entries(this.f.jobs)) {
      const status = this.s.machines[id]!.status;
      const stopped = status === 'FAULT' || status === 'MAINTENANCE' || status === 'OFFLINE';
      const out = this.f.batches[job.out]!;
      const want = stopped ? 'BLOCKED' : 'PROCESSING';
      if (out.status !== want) this.move(out, want);
    }
  }

  closeBucket(): void {
    for (const io of Object.values(this.f.io)) {
      io.win.push(io.cur);
      if (io.win.length > IO_BUCKETS) io.win.shift();
      io.cur = [0, 0];
    }
    const q = this.f.inspected;
    q.win.push(q.cur);
    if (q.win.length > QUALITY_BUCKETS) q.win.shift();
    q.cur = [0, 0];
  }

  /** Saves every active batch again, for a database that may be older than this state. */
  saveAll(): void {
    for (const b of Object.values(this.f.batches)) this.events().batches.set(b.id, { ...b });
  }
}

export const departmentAt = (machineId: string | null): string | null =>
  machineId ? (machineById.get(machineId)?.departmentId ?? null) : null;

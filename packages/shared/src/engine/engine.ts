import {
  BATCH_QTY,
  MIN_BATCH,
  aggregateOee,
  type AlarmDto,
  BASE_DEMAND,
  bufferById,
  BUFFERS,
  BUILDINGS,
  DEPARTMENTS,
  departmentById,
  type KpiSet,
  type LiveState,
  type MachineDef,
  type MachinePlacement,
  type MachineLive,
  machineById,
  MACHINES,
  type MachineStatus,
  type MaintenanceTaskDto,
  type MovementDto,
  PRODUCTS,
  PROFILES,
  safeDiv,
  type Severity,
  SHARED_TAPE_STAGES,
  simTimeToIso,
  slotCount,
  stageById,
  STAGES,
  type StageDef,
  type WarehouseDef,
  type WarehouseItemDef,
  WALKED_LAYOUT,
  WAREHOUSES,
  doorById,
  type DoorFault,
  type DoorLive,
  isHalted,
} from '../index';
import { hashString, nextRandom } from './rng';
import {
  addCounters,
  BUCKET_MIN,
  type Counters,
  DAY_MIN,
  type EngineEvents,
  type EngineState,
  type MachineRt,
  type Modifier,
  newCounters,
  newEvents,
  type WarehouseRt,
  WINDOW_BUCKETS,
} from './state';
import { FlowLedger, newFlow } from './flow';
import { flowLive, takeSample } from './flow-view';
import { DEFECT_SCALE, fedItem, showLimit, showRate, showStart, showTarget } from './show';
import { newShow } from './yard';

const AMBIENT = 27;
/** Lines normally run slightly below ideal speed. */
const LINE_SPEED = 0.92;
/** Demo pacing: failures arrive a little more often than the profile values. */
const FAILURE_PACE = 1.4;
const TREND_POINTS = 180;
/** A machine between two jobs counts as running for this long before it counts as idle. */
const CHANGEOVER_MIN = 1;
/** Machines slow down, but not below this share, as their output stock fills up. */
const MIN_THROTTLE = 0.35;

/** Department whose output represents a building (and the site). */
const HEADLINE_DEPARTMENT: Record<string, string> = { F1: 'SLD', F2: 'DYE', F3: 'PCK', site: 'PCK' };

const machinesByStage = new Map<string, MachineDef[]>();
for (const m of MACHINES) machinesByStage.set(m.stageId, [...(machinesByStage.get(m.stageId) ?? []), m]);
const machinesByDept = new Map(
  DEPARTMENTS.map((d) => [d.id, MACHINES.filter((m) => m.departmentId === d.id)]),
);

export class SimulationError extends Error {
  constructor(
    message: string,
    readonly statusCode = 400,
  ) {
    super(message);
  }
}

/**
 * Deterministic factory simulation. Pure state machine: no I/O, no clock, no Math.random.
 * The same seed and the same sequence of commands always produce the same state.
 */
export class SimulationEngine {
  private events: EngineEvents = newEvents();
  readonly flow: FlowLedger;

  private constructor(
    readonly state: EngineState,
    record = true,
  ) {
    // Snapshots from before batch tracking keep their stock, which becomes the first batches.
    const adopt = !(state as Partial<EngineState>).flow;
    if (adopt) state.flow = newFlow();
    this.flow = new FlowLedger(state, () => this.events, record);
    if (adopt) this.flow.adoptStock();
    this.flow.adoptTransports();
  }

  /** `show` starts the visual simulation (see show.ts) instead of the full one. */
  static create(seed = 20260105, show = false): SimulationEngine {
    const machines: Record<string, MachineRt> = {};
    for (const m of MACHINES) {
      const p = PROFILES[m.type];
      const rng = hashString(m.id, seed);
      machines[m.id] = {
        status: 'RUNNING',
        reason: null,
        statusSince: 0,
        rng,
        health: show ? 100 : 82 + (Math.abs(rng) % 17),
        temperature: p.nominalTemp,
        vibration: p.nominalVib,
        power: p.powerRun,
        rate: 0,
        load: 0,
        fault: null,
        until: null,
        scenarioFault: false,
        idleKind: null,
        taskId: null,
        lastMaintenance: -((Math.abs(rng) % 28) + 2) * DAY_MIN,
        cur: newCounters(),
        win: [],
        day: newCounters(),
        tot: newCounters(),
      };
    }
    const warehouses: Record<string, WarehouseRt> = {};
    let seq = 1;
    for (const w of WAREHOUSES) {
      const rt: WarehouseRt = {
        slots: Array.from({ length: slotCount(w) }, () => null),
        current: null,
        lastSlot: 0,
        queue: 0,
        inboundToday: 0,
        outboundToday: 0,
        arrivals: [],
        receiving: {},
        recent: [],
        rng: hashString(w.id, seed),
      };
      for (const item of w.items) {
        const pallets = show ? showStart(item.id) : item.initialPallets;
        for (let i = 0; i < pallets; i++) {
          const slot = pickFreeSlot(rt);
          if (slot >= 0) rt.slots[slot] = { item: item.id, qty: item.palletQty, seq: seq++, batch: '' };
        }
      }
      warehouses[w.id] = rt;
    }
    const state: Omit<EngineState, 'flow'> = {
      version: 1,
      seed,
      t: 0,
      tick: 0,
      seq,
      machines,
      buffers: Object.fromEntries(BUFFERS.map((b) => [b.id, b.initial])),
      warehouses,
      alarms: {},
      alarmsRaised: 0,
      tasks: {},
      downtime: {},
      mods: [],
      scenario: null,
      owed: Object.fromEntries(PRODUCTS.map((p) => [p.id, 0])),
      shippedToday: 0,
      shippedTotal: 0,
      trend: [],
      trendAcc: {},
      ...(show ? { show: newShow(), layout: WALKED_LAYOUT } : {}),
    };
    return new SimulationEngine(state as EngineState);
  }

  static fromState(state: EngineState): SimulationEngine {
    return new SimulationEngine(state);
  }

  /** A copy. Copies for what-if runs need not record the material flow. */
  clone(record = true): SimulationEngine {
    return new SimulationEngine(structuredClone(this.state), record);
  }

  /** Returns everything that happened since the last call, for persistence. */
  drainEvents(): EngineEvents {
    const e = this.events;
    this.events = newEvents();
    return e;
  }

  /** Tells the engine where machines stand, which decides where vehicles can drive. */
  setLayout(placements: readonly MachinePlacement[]): void {
    const moved = placements.filter((p) => {
      const m = this.def(p.machineId);
      return p.x !== m.x || p.z !== m.z || p.rotation !== m.rotation;
    });
    const next: Record<string, MachinePlacement | undefined> = this.state.show ? { ...WALKED_LAYOUT } : {};
    for (const { machineId, x, z, rotation } of moved.sort((a, b) => (a.machineId < b.machineId ? -1 : 1)))
      next[machineId] = { machineId, x, z, rotation };
    if (JSON.stringify(next) === JSON.stringify(this.state.layout ?? {})) return;
    this.state.layout = next;
    this.flow.fleet.replan();
  }

  machine(id: string): MachineRt {
    const m = this.state.machines[id];
    if (!m) throw new SimulationError(`Unknown machine ${id}`, 404);
    return m;
  }

  runFor(minutes: number): void {
    const steps = Math.round(minutes / this.tickMin);
    for (let i = 0; i < steps; i++) this.step();
  }

  // ---------------------------------------------------------------- step

  /**
   * Minutes in one step. A whole power of two, so that no rounding errors add up over any number of steps. Shorter steps
   * let the same factory be watched at a calmer pace without its movements being cut into visible pieces.
   */
  get tickMin(): number {
    return this.flow.tickMin;
  }
  set tickMin(min: number) {
    if (!(min > 0) || !Number.isInteger(Math.log2(min))) throw new Error('A step has to be a power of two');
    this.flow.tickMin = min;
  }

  step(): void {
    const s = this.state;
    const dt = this.tickMin;
    const dayBefore = Math.floor(s.t / DAY_MIN);
    s.tick++;
    s.t += dt;
    if (Math.floor(s.t / DAY_MIN) !== dayBefore) this.startDay();

    this.expireModifiers();
    this.updateTasks();

    const noise: Record<string, number> = {};
    for (const def of MACHINES) noise[def.id] = this.updateCondition(def, dt);
    this.flow.moveTransports(dt);

    const good: Record<string, number> = {};
    for (const stage of this.stageOrder()) {
      const machines = machinesByStage.get(stage.id) ?? [];
      // Rotate which machine pulls first so parallel machines share scarce input fairly.
      for (let i = 0; i < machines.length; i++) {
        const def = machines[(i + s.tick) % machines.length]!;
        good[def.id] = this.runStage(def, stage, dt);
      }
    }

    if (!s.show) this.addDemand(dt);
    for (const w of WAREHOUSES) this.runWarehouse(w, dt, good);
    const shipped = s.show ? this.flow.yard.step(dt) : this.flow.dispatchTruck();
    s.shippedToday += shipped;
    s.shippedTotal += shipped;
    this.flow.updateJobStatus();

    for (const def of MACHINES) this.updateMeters(def, dt, good[def.id] ?? 0, noise[def.id] ?? 0);
    if (!s.show) {
      this.updateTrend(good);
      this.updateProcessAlarms();
    }

    if (Math.abs(s.t % BUCKET_MIN) < 1e-9) this.closeBucket();
  }

  private startDay(): void {
    const s = this.state;
    for (const m of Object.values(s.machines)) m.day = newCounters();
    for (const w of Object.values(s.warehouses)) {
      w.inboundToday = 0;
      w.outboundToday = 0;
    }
    s.shippedToday = 0;
  }

  private stageOrder(): StageDef[] {
    const order = [...STAGES];
    const first = order.findIndex((x) => x.id === SHARED_TAPE_STAGES[0]);
    const shared = order.splice(first, SHARED_TAPE_STAGES.length);
    const k = this.state.tick % shared.length;
    order.splice(first, 0, ...shared.slice(k), ...shared.slice(0, k));
    return order;
  }

  /** Failures, warnings and repairs. Returns a noise value in [-1, 1]. Always draws three numbers. */
  private updateCondition(def: MachineDef, dt: number): number {
    const m = this.machine(def.id);
    const p = PROFILES[def.type];
    const u: number[] = [];
    for (let i = 0; i < 3; i++) {
      const r = nextRandom(m.rng);
      m.rng = r.state;
      u.push(r.value);
    }
    const [hazard, detail, noise] = u as [number, number, number];
    if (this.state.show) return noise * 2 - 1;
    const t = this.state.t;

    if (m.status === 'FAULT' || m.status === 'MAINTENANCE') {
      if (m.until !== null && t >= m.until) this.restore(def);
    } else if (m.status === 'WARNING') {
      if (m.until !== null && t >= m.until) {
        if (detail < 0.3) this.fault(def, detail / 0.3, t + p.mttrMin * (0.6 + detail * 3));
        else this.restore(def);
      }
    } else if (m.status === 'RUNNING') {
      const wear = 1 + (100 - m.health) / 50;
      const pFault = ((dt * FAILURE_PACE) / p.mtbfMin) * wear;
      const pWarn = (dt / (p.mtbfMin * 1.1)) * wear;
      if (hazard < pFault) this.fault(def, detail, t + p.mttrMin * (0.5 + detail));
      else if (hazard < pFault + pWarn) this.warn(def, t + 8 + detail * 14);
    }
    if (m.status === 'RUNNING' || m.status === 'WARNING') m.health = Math.max(20, m.health - 0.006 * dt);
    return noise * 2 - 1;
  }

  private rateFactor(def: MachineDef): number {
    let f = this.state.show ? this.showSpeed(def) : this.lineSpeed();
    for (const mod of this.state.mods) {
      if (mod.kind === 'stageRate' && mod.stageIds.includes(def.stageId)) f *= mod.factor;
    }
    if (this.machine(def.id).status === 'WARNING') f *= 0.7;
    return f * (1 + 0.015 * Math.sin(this.state.t / 23 + (hashString(def.id) % 100)));
  }

  /** In the visual simulation a stage follows the stock it works for. */
  private showSpeed(def: MachineDef): number {
    const stage = stageById.get(def.stageId);
    if (!stage) return 1;
    const id = fedItem(stage.id);
    return showRate(stage, id === null ? null : this.stockOf(id), this.state.t);
  }

  /** Pallets of an item in its store, with what stands ready to be stored. */
  private stockOf(itemId: string): number {
    const w = WAREHOUSES.find((x) => x.items.some((i) => i.id === itemId))!;
    const item = w.items.find((i) => i.id === itemId)!;
    const loose =
      item.source.kind === 'buffer' ? this.state.buffers[item.source.buffer]! / item.palletQty : 0;
    return palletCount(this.state.warehouses[w.id]!, itemId) + loose;
  }

  /** Higher demand pushes lines toward ideal speed. */
  private lineSpeed(): number {
    return Math.min(1, LINE_SPEED * (1 + 0.5 * (this.demandFactor() - 1)));
  }

  demandFactor(): number {
    return this.state.mods.reduce((f, m) => (m.kind === 'demand' ? f * m.factor : f), 1);
  }

  /** Works on the machine's job, and starts the next one when material and space allow. Returns good units made. */
  private runStage(def: MachineDef, stage: StageDef, dt: number): number {
    const m = this.machine(def.id);
    m.load = 0;
    // A halted machine holds its job as it is: nothing is made, and nothing is finished.
    if (isHalted(m.status)) return 0;

    const p = PROFILES[def.type];
    const cap = def.idealRate * dt * this.rateFactor(def);
    const wear = (100 - m.health) / 100;
    const speedPenalty = this.lineSpeed() > 0.96 ? 1.5 : 1;
    const defect = p.defectRate * DEFECT_SCALE * (1 + wear) * (m.status === 'WARNING' ? 3 : 1) * speedPenalty;

    let made = 0;
    let good = 0;
    let budget = cap;
    while (budget > cap * 1e-6) {
      const job = this.flow.job(def.id) ?? this.flow.startJob(def, stage);
      if (!job) break;
      const output = stage.recipes[job.recipe]!.output;
      const fill = this.state.buffers[output]! / bufferById.get(output)!.capacity;
      const throttle = fill <= 0.85 ? 1 : Math.max(MIN_THROTTLE, (1 - fill) / 0.15);
      const q = Math.min(budget * throttle, job.qty - job.done);
      const bad = q * Math.min(0.3, defect * job.qf);
      job.done += q;
      job.rejected += bad;
      made += q;
      good += q - bad;
      budget -= q / throttle;
      if (job.qty - job.done <= 1e-9) this.flow.finishJob(def, stage);
    }

    if (made > 0) {
      delete this.flow.f.waiting[def.id];
      if (m.status === 'IDLE') this.setStatus(def, 'RUNNING', null);
      m.idleKind = null;
    } else {
      const since = (this.flow.f.waiting[def.id] ??= this.state.t);
      if (m.status !== 'WARNING' && this.state.t - since >= CHANGEOVER_MIN) this.explainIdle(def, stage);
    }
    m.load = safeDiv(made, def.idealRate * dt);
    for (const c of [m.cur, m.day, m.tot]) {
      c.total += made;
      c.good += good;
    }
    return good;
  }

  private explainIdle(def: MachineDef, stage: StageDef): void {
    const m = this.machine(def.id);
    const starved = this.flow.starved(stage);
    let reason: string;
    if (starved) {
      const inputs = stage.recipes.flatMap((r) => r.inputs);
      const scarcest = inputs.reduce((a, b) =>
        this.state.buffers[a.buffer]! / a.perUnit <= this.state.buffers[b.buffer]! / b.perUnit ? a : b,
      );
      reason = `Waiting for material: ${bufferById.get(scarcest.buffer)!.name}`;
    } else {
      const ready = stage.recipes.find((r) => this.flow.inputLimit(r) >= BATCH_QTY[stage.id]! * MIN_BATCH)!;
      reason = `Blocked: ${bufferById.get(ready.output)!.name} is full`;
    }
    m.idleKind = starved ? 'starved' : 'blocked';
    this.setStatus(def, 'IDLE', reason);
  }

  // ---------------------------------------------------------------- warehouse

  private addDemand(dt: number): void {
    const rate = BASE_DEMAND * this.demandFactor();
    for (const p of PRODUCTS) this.state.owed[p.id]! += rate * p.mix * dt;
  }

  private runWarehouse(w: WarehouseDef, dt: number, good: Record<string, number>): void {
    const s = this.state;
    const rt = s.warehouses[w.id]!;
    const m = this.machine(w.machineId);

    for (const item of w.items) {
      // Trucks of the visual simulation bring what is ordered to the receiving dock (see Yard).
      if (item.source.kind !== 'supplier' || s.show) continue;
      const blocked = s.mods.some((x) => x.kind === 'noSupply' && x.itemId === item.id);
      const onOrder = rt.arrivals.filter((a) => a.itemId === item.id).reduce((n, a) => n + a.pallets, 0);
      const have = palletCount(rt, item.id) + (rt.receiving[item.id] ?? 0) + onOrder;
      if (!blocked && have <= item.source.reorderAt) {
        rt.arrivals.push({
          itemId: item.id,
          at: s.t + item.source.leadMin,
          pallets: item.source.orderUpTo - have,
        });
      }
      for (const a of rt.arrivals) {
        if (a.itemId === item.id && a.at <= s.t && !blocked) {
          rt.receiving[item.id] = (rt.receiving[item.id] ?? 0) + a.pallets;
          for (let i = 0; i < a.pallets; i++) this.flow.receive(w.machineId, item);
          a.pallets = 0;
        }
      }
    }
    rt.arrivals = rt.arrivals.filter((a) => a.pallets > 0);

    const candidates = this.warehouseCandidates(w, rt);
    rt.queue = candidates.length;
    m.load = 0;
    if (isHalted(m.status)) return;

    let slow = m.status === 'WARNING' ? 1.4 : 1;
    for (const mod of s.mods) if (mod.kind === 'crane' && mod.warehouseId === w.id) slow *= mod.factor;
    let budget = dt / slow;
    let busy = 0;
    while (budget > 1e-9) {
      if (!rt.current) {
        const next = this.warehouseCandidates(w, rt)[0];
        if (!next) break;
        this.startMove(w, rt, next.item, next.direction);
      }
      const task = rt.current!;
      const used = Math.min(budget, task.remaining);
      task.remaining -= used;
      budget -= used;
      busy += used;
      if (task.remaining <= 1e-9) {
        this.finishMove(w, rt);
        good[w.machineId] = (good[w.machineId] ?? 0) + 1;
        for (const c of [m.cur, m.day, m.tot]) {
          c.total += 1;
          c.good += 1;
        }
      }
    }
    m.load = safeDiv(busy * slow, dt);
  }

  private warehouseCandidates(
    w: WarehouseDef,
    rt: WarehouseRt,
  ): { item: WarehouseItemDef; direction: 'INBOUND' | 'OUTBOUND'; urgency: number }[] {
    const s = this.state;
    const free = rt.slots.some((x) => x === null);
    const out: { item: WarehouseItemDef; direction: 'INBOUND' | 'OUTBOUND'; urgency: number }[] = [];
    for (const item of w.items) {
      const pallets = palletCount(rt, item.id);
      const most = s.show ? showLimit(item.id) : item.maxPallets;
      if (pallets > 0) {
        if (item.sink.kind === 'buffer') {
          // Pallets already on the way count, so that one shortage is not ordered twice.
          const level = s.buffers[item.sink.buffer]! + this.flow.inTransit(item.sink.buffer);
          if (level < item.sink.reorderPoint && this.flow.room(item.sink.buffer) >= item.palletQty) {
            out.push({ item, direction: 'OUTBOUND', urgency: 0.4 + 1 - level / item.sink.reorderPoint });
          }
        } else if (s.show) {
          // Ships what is above its aim, as long as there is a place on the dock.
          const aim = showTarget(item.id, s.t);
          if (pallets > aim && this.flow.yard.hasRoom)
            out.push({ item, direction: 'OUTBOUND', urgency: 0.4 + (pallets - aim) / aim });
        } else {
          const owed = s.owed[item.sink.productId]!;
          const early = pallets > item.maxPallets * 0.7;
          if (owed >= item.palletQty || early) {
            out.push({
              item,
              direction: 'OUTBOUND',
              urgency: early ? 1 : Math.min(1, 0.3 + owed / (item.palletQty * 8)),
            });
          }
        }
      }
      if (free && pallets < most) {
        if (item.source.kind === 'supplier') {
          if ((rt.receiving[item.id] ?? 0) > 0)
            out.push({ item, direction: 'INBOUND', urgency: pallets <= 2 ? 1.2 : 0.35 });
        } else {
          const level = s.buffers[item.source.buffer]!;
          if (level >= item.palletQty - 1e-6) {
            out.push({
              item,
              direction: 'INBOUND',
              urgency: 0.2 + level / bufferById.get(item.source.buffer)!.capacity,
            });
          }
        }
      }
    }
    return out.sort((a, b) => b.urgency - a.urgency || a.item.id.localeCompare(b.item.id));
  }

  private startMove(
    w: WarehouseDef,
    rt: WarehouseRt,
    item: WarehouseItemDef,
    direction: 'INBOUND' | 'OUTBOUND',
  ): void {
    if (direction === 'INBOUND') {
      const slot = pickFreeSlot(rt);
      if (item.source.kind === 'supplier') rt.receiving[item.id]! -= 1;
      const batch = this.flow.pickInbound(w.machineId, item, slot);
      rt.current = { itemId: item.id, direction, qty: item.palletQty, slot, remaining: w.cycleMin, batch };
    } else {
      let slot = -1;
      let oldest = Infinity;
      rt.slots.forEach((x, i) => {
        if (x?.item === item.id && x.seq < oldest) {
          oldest = x.seq;
          slot = i;
        }
      });
      const { qty, batch } = rt.slots[slot]!;
      rt.current = { itemId: item.id, direction, qty, slot, remaining: w.cycleMin, batch };
      rt.slots[slot] = null;
      this.flow.pickOutbound(batch);
    }
  }

  private finishMove(w: WarehouseDef, rt: WarehouseRt): void {
    const s = this.state;
    const task = rt.current!;
    const item = w.items.find((i) => i.id === task.itemId)!;
    if (task.direction === 'INBOUND') {
      rt.slots[task.slot] = { item: item.id, qty: task.qty, seq: s.seq++, batch: task.batch };
      this.flow.stored(task.batch, w.machineId, task.slot);
      rt.inboundToday++;
    } else {
      this.flow.release(task.batch, w.machineId, item);
      if (item.sink.kind === 'shipping' && !s.show) s.owed[item.sink.productId]! -= task.qty;
      rt.outboundToday++;
    }
    rt.lastSlot = task.slot;
    rt.atStation = task.direction === 'OUTBOUND';
    rt.current = null;
    const move: MovementDto = {
      id: `MV-${s.seq++}`,
      warehouseId: w.id,
      itemId: item.id,
      direction: task.direction,
      quantity: task.qty,
      slot: task.slot,
      simMinute: s.t,
    };
    this.events.movements.push(move);
    rt.recent = [move, ...rt.recent].slice(0, 12);
  }

  // ---------------------------------------------------------------- meters

  private updateMeters(def: MachineDef, dt: number, good: number, noise: number): void {
    const m = this.machine(def.id);
    const p = PROFILES[def.type];
    const active = m.status === 'RUNNING' || m.status === 'WARNING';
    const load = active ? Math.min(1.1, m.load) : 0;
    const wear = (100 - m.health) / 100;

    let tempTarget = AMBIENT + (p.nominalTemp - AMBIENT) * (active ? 0.45 + 0.55 * load : 0.2);
    let vibTarget = active ? p.nominalVib * (0.4 + 0.6 * load) * (1 + wear * 0.6) : 0;
    if (m.status === 'WARNING') {
      if (p.warning.sensor === 'temperature') tempTarget = p.warnTemp * 1.06;
      else vibTarget = p.warnVib * 1.12;
    }
    if (m.status === 'FAULT' && m.fault?.category === 'Thermal' && this.state.t - m.statusSince < 6) {
      tempTarget = p.warnTemp * 1.12;
    }
    m.temperature += (tempTarget - m.temperature) * (1 - Math.exp(-dt / 3)) + noise * 0.15;
    m.vibration = Math.max(
      0,
      m.vibration +
        (vibTarget - m.vibration) * (1 - Math.exp(-dt / 0.8)) +
        (active ? noise * p.nominalVib * 0.03 : 0),
    );
    m.power =
      m.status === 'OFFLINE'
        ? 0
        : m.status === 'MAINTENANCE'
          ? p.powerIdle * 0.3
          : active
            ? p.powerIdle + (p.powerRun - p.powerIdle) * load
            : p.powerIdle;
    m.rate += (good / dt - m.rate) * 0.25;
    if (!active) m.rate = 0;

    const planned = m.status !== 'MAINTENANCE' && m.status !== 'OFFLINE';
    for (const c of [m.cur, m.day, m.tot]) {
      if (planned) c.planned += dt;
      if (active) c.operating += dt;
      if (m.status === 'FAULT') c.downtime += dt;
      if (m.status === 'IDLE' || m.status === 'PAUSED') c.idle += dt;
      c.energy += (m.power * dt) / 60;
    }
  }

  private updateTrend(good: Record<string, number>): void {
    const s = this.state;
    for (const d of DEPARTMENTS) {
      let q = 0;
      for (const m of machinesByDept.get(d.id)!) if (m.stageId === d.outputStage) q += good[m.id] ?? 0;
      s.trendAcc[d.id] = (s.trendAcc[d.id] ?? 0) + q;
    }
    if (Math.abs(s.t % 1) > 1e-9) return;
    s.trend.push({ t: s.t, packed: s.trendAcc['PCK'] ?? 0, dept: s.trendAcc });
    if (s.trend.length > TREND_POINTS) s.trend.shift();
    s.trendAcc = {};
  }

  private closeBucket(): void {
    for (const def of MACHINES) {
      const m = this.machine(def.id);
      this.events.buckets.push({
        machineId: def.id,
        simMinute: this.state.t,
        counters: m.cur,
        temperature: m.temperature,
        vibration: m.vibration,
        power: m.power,
      });
      m.win.push(m.cur);
      if (m.win.length > WINDOW_BUCKETS) m.win.shift();
      m.cur = newCounters();
    }
    this.flow.closeBucket();
    if (!this.state.show) this.sample();
  }

  private sample(): void {
    this.events.samples.push(takeSample(this));
  }

  // ---------------------------------------------------------------- status & alarms

  private setStatus(def: MachineDef, status: MachineStatus, reason: string | null): void {
    const m = this.machine(def.id);
    if (m.status === status && m.reason === reason) return;
    const s = this.state;
    const changed = m.status !== status;
    const before = m.status;
    m.status = status;
    m.reason = reason;
    if (status !== 'IDLE') m.idleKind = null;
    if (status !== 'PAUSED') m.held = null;
    if (!changed) return;
    m.statusSince = s.t;
    this.events.states.push({ machineId: def.id, simMinute: s.t, status, reason });
    const job = this.flow.job(def.id);
    const note = {
      machineId: def.id,
      batch: job ? this.flow.get(job.out) : null,
      ...(reason ? { note: reason } : {}),
    };
    if (status === 'IDLE' && m.idleKind === 'starved') this.flow.log('INVENTORY_SHORTAGE', note);
    else if (status === 'IDLE' || isHalted(status)) this.flow.log('MACHINE_BLOCKED', note);
    else if (before !== 'RUNNING' && before !== 'WARNING') this.flow.log('MACHINE_RECOVERED', note);

    const open = s.downtime[def.id];
    if (open) {
      open.endMinute = s.t;
      // Sub-minute starvation blips are noise, not downtime events.
      const isIdle = open.category === 'Material shortage' || open.category === 'Blocked downstream';
      if (!isIdle || s.t - open.startMinute >= 1) this.events.downtime.set(open.id, { ...open });
      delete s.downtime[def.id];
    }
    const category =
      status === 'FAULT'
        ? (m.fault?.category ?? 'Mechanical')
        : status === 'MAINTENANCE'
          ? 'Planned maintenance'
          : status === 'PAUSED'
            ? 'Operator pause'
            : status === 'IDLE'
              ? m.idleKind === 'blocked'
                ? 'Blocked downstream'
                : 'Material shortage'
              : null;
    if (category) {
      const ev = {
        id: `DT-${s.seq++}`,
        machineId: def.id,
        category,
        reason: reason ?? category,
        startMinute: s.t,
        endMinute: null,
      };
      s.downtime[def.id] = ev;
      if (status !== 'IDLE') this.events.downtime.set(ev.id, { ...ev });
    }
  }

  private raise(
    key: string,
    code: string,
    machineId: string | null,
    departmentId: string,
    severity: Severity,
    description: string,
  ): void {
    const s = this.state;
    if (s.alarms[key]) return;
    const alarm: AlarmDto = {
      id: `ALM-${String(s.seq++).padStart(6, '0')}`,
      code,
      machineId,
      buildingId: departmentById.get(departmentId)!.buildingId,
      departmentId,
      severity,
      description,
      status: 'ACTIVE',
      simMinute: s.t,
      acknowledgedAt: null,
      resolvedAt: null,
    };
    s.alarms[key] = alarm;
    s.alarmsRaised++;
    this.events.alarms.set(alarm.id, { ...alarm });
  }

  /** Alarms resolve only when the underlying condition ends. */
  private clear(key: string): void {
    const alarm = this.state.alarms[key];
    if (!alarm) return;
    alarm.status = 'RESOLVED';
    alarm.resolvedAt = this.state.t;
    this.events.alarms.set(alarm.id, { ...alarm });
    delete this.state.alarms[key];
  }

  private fault(def: MachineDef, pick: number, until: number | null, scenario = false): void {
    const m = this.machine(def.id);
    const p = PROFILES[def.type];
    const mode = p.faults[Math.min(p.faults.length - 1, Math.floor(Math.abs(pick) * p.faults.length))]!;
    m.fault = mode;
    m.until = until;
    m.scenarioFault = scenario;
    m.health = Math.max(20, m.health - 3);
    this.clear(`warn:${def.id}`);
    this.setStatus(def, 'FAULT', mode.text);
    this.raise(
      `fault:${def.id}`,
      mode.code,
      def.id,
      def.departmentId,
      'CRITICAL',
      `${mode.text} (${def.id})`,
    );
  }

  private warn(def: MachineDef, until: number | null): void {
    const m = this.machine(def.id);
    const w = PROFILES[def.type].warning;
    m.fault = w;
    m.until = until;
    this.setStatus(def, 'WARNING', w.text);
    this.raise(`warn:${def.id}`, w.code, def.id, def.departmentId, 'WARNING', `${w.text} (${def.id})`);
  }

  /** Back to RUNNING; closes the related alarms and any maintenance in progress. */
  private restore(def: MachineDef): void {
    const m = this.machine(def.id);
    const s = this.state;
    if (m.status === 'MAINTENANCE') {
      m.health = 100;
      m.lastMaintenance = s.t;
      const task = m.taskId ? s.tasks[m.taskId] : undefined;
      if (task) {
        task.status = 'COMPLETED';
        task.completedAt = s.t;
        this.events.tasks.set(task.id, { ...task });
        delete s.tasks[task.id];
      }
      m.taskId = null;
    } else if (m.status === 'FAULT') {
      m.health = Math.min(100, m.health + 6);
    }
    m.fault = null;
    m.until = null;
    m.scenarioFault = false;
    this.clear(`fault:${def.id}`);
    this.clear(`warn:${def.id}`);
    this.setStatus(def, 'RUNNING', null);
  }

  private updateProcessAlarms(): void {
    const s = this.state;
    for (const def of MACHINES) {
      const m = s.machines[def.id]!;
      const key = `starve:${def.id}`;
      if (m.status === 'IDLE' && s.t - m.statusSince >= 5) {
        const shortage = m.idleKind === 'starved';
        this.raise(
          key,
          shortage ? 'MAT-SHORT' : 'LINE-BLOCK',
          def.id,
          def.departmentId,
          'WARNING',
          `${m.reason ?? 'Stopped'} (${def.id})`,
        );
      } else if (m.status !== 'IDLE') this.clear(key);
    }
    if (Math.abs(s.t % 1) > 1e-9) return;
    for (const w of WAREHOUSES) {
      for (const item of w.items) {
        if (item.source.kind !== 'supplier') continue;
        const n = palletCount(s.warehouses[w.id]!, item.id);
        const key = `stock:${item.id}`;
        if (n <= 2 && !s.alarms[key])
          this.flow.log('INVENTORY_SHORTAGE', { machineId: w.machineId, note: `Low stock: ${item.name}` });
        if (n <= 2)
          this.raise(
            key,
            'STOCK-LOW',
            w.machineId,
            w.id,
            n === 0 ? 'CRITICAL' : 'WARNING',
            `Low stock: ${item.name} (${n} pallets left)`,
          );
        else if (n >= 5) this.clear(key);
      }
    }
    if (s.t < 60) return;
    for (const d of DEPARTMENTS) {
      if (!d.outputStage) continue;
      const a = this.departmentAchievement(d.id, 6);
      const key = `target:${d.id}`;
      if (a < 0.6)
        this.raise(key, 'OUT-LOW', null, d.id, 'WARNING', `Production output below target: ${d.name}`);
      else if (a > 0.75) this.clear(key);
    }
  }

  // ---------------------------------------------------------------- commands

  private def(id: string): MachineDef {
    const d = machineById.get(id);
    if (!d) throw new SimulationError(`Unknown machine ${id}`, 404);
    return d;
  }

  /**
   * Simulated door fault, or its recovery. Only the simulated factory is affected: vehicles stop in front of the door
   * and look for another way, and transports that have none wait.
   */
  setDoorFault(id: string, fault: DoorFault | null): DoorLive {
    const door = this.state.flow.doors?.find((d) => d.id === id);
    if (!doorById.has(id)) throw new SimulationError('Unknown door', 404);
    if (fault && door?.fault) throw new SimulationError('Door is already out of service', 409);
    if (!fault && !door?.fault) throw new SimulationError('Door is in service', 409);
    this.flow.fleet.setDoorFault(id, fault);
    return this.flow.fleet.doorsLive().find((d) => d.id === id)!;
  }

  /** Operator-triggered failure: stays until recoverMachine is called. */
  failMachine(id: string): void {
    const def = this.def(id);
    if (this.machine(id).status === 'FAULT') throw new SimulationError('Machine is already in FAULT', 409);
    if (this.machine(id).status === 'MAINTENANCE')
      throw new SimulationError('Machine is under maintenance', 409);
    this.fault(def, 0, null);
  }

  warnMachine(id: string): void {
    const def = this.def(id);
    const st = this.machine(id).status;
    if (st !== 'RUNNING' && st !== 'IDLE')
      throw new SimulationError(`Cannot simulate a warning while ${st}`, 409);
    this.warn(def, null);
  }

  recoverMachine(id: string): void {
    const def = this.def(id);
    const st = this.machine(id).status;
    if (st === 'PAUSED') return this.resumeMachine(id);
    if (st === 'RUNNING' || st === 'IDLE') throw new SimulationError('Machine does not need recovery', 409);
    this.restore(def);
  }

  /**
   * Operator stop of one machine, as with the red button on its panel. The job stays in the machine where it is: nothing
   * more is made of it, nothing is finished and no material leaves, until resumeMachine. The rest of the factory goes
   * on, and material for this machine goes to others of its stage where there are any. Storage cranes are not paused
   * this way.
   */
  pauseMachine(id: string): void {
    const def = this.def(id);
    const m = this.machine(id);
    if (def.stageId === 'wh') throw new SimulationError('Storage cranes cannot be paused', 400);
    if (m.status === 'PAUSED') throw new SimulationError('Machine is already paused', 409);
    if (m.status !== 'RUNNING' && m.status !== 'IDLE' && m.status !== 'WARNING')
      throw new SimulationError(`Cannot pause a machine while ${m.status}`, 409);
    const held =
      m.status === 'WARNING'
        ? { reason: m.reason, left: m.until === null ? null : m.until - this.state.t }
        : null;
    this.setStatus(def, 'PAUSED', 'Paused by operator');
    m.held = held;
  }

  /** Ends an operator pause: the machine goes on with the job it holds, from where it stopped. */
  resumeMachine(id: string): void {
    const def = this.def(id);
    const m = this.machine(id);
    if (m.status !== 'PAUSED') throw new SimulationError('Machine is not paused', 409);
    const held = m.held ?? null;
    // Whether it is starved or blocked is worked out afresh, after the usual change-over time.
    delete this.flow.f.waiting[def.id];
    if (held) {
      m.until = held.left === null ? null : this.state.t + held.left;
      this.setStatus(def, 'WARNING', held.reason);
    } else this.setStatus(def, 'RUNNING', null);
  }

  setOffline(id: string): void {
    const def = this.def(id);
    const m = this.machine(id);
    if (m.status === 'OFFLINE') throw new SimulationError('Machine is already offline', 409);
    if (m.status === 'MAINTENANCE') throw new SimulationError('Machine is under maintenance', 409);
    this.clear(`fault:${id}`);
    this.clear(`warn:${id}`);
    m.until = null;
    this.setStatus(def, 'OFFLINE', 'Taken offline by operator');
  }

  acknowledgeAlarm(id: string): AlarmDto {
    const alarm = Object.values(this.state.alarms).find((a) => a.id === id);
    if (!alarm) throw new SimulationError('Alarm is not open', 404);
    if (alarm.status !== 'ACTIVE') throw new SimulationError('Alarm is already acknowledged', 409);
    alarm.status = 'ACKNOWLEDGED';
    alarm.acknowledgedAt = this.state.t;
    this.events.alarms.set(alarm.id, { ...alarm });
    return { ...alarm };
  }

  createTask(
    input: Pick<
      MaintenanceTaskDto,
      'machineId' | 'title' | 'type' | 'dueMinute' | 'durationMin' | 'autoStart' | 'notes'
    >,
  ): MaintenanceTaskDto {
    this.def(input.machineId);
    const task: MaintenanceTaskDto = {
      machineId: input.machineId,
      title: input.title,
      type: input.type,
      dueMinute: input.dueMinute,
      durationMin: input.durationMin,
      autoStart: input.autoStart,
      notes: input.notes,
      id: `MT-${String(this.state.seq++).padStart(5, '0')}`,
      status: 'SCHEDULED',
      startedAt: null,
      completedAt: null,
    };
    this.state.tasks[task.id] = task;
    this.events.tasks.set(task.id, { ...task });
    return { ...task };
  }

  updateTask(
    id: string,
    patch: Partial<
      Pick<MaintenanceTaskDto, 'title' | 'type' | 'dueMinute' | 'durationMin' | 'autoStart' | 'notes'>
    >,
  ): MaintenanceTaskDto {
    const task = this.openTask(id);
    Object.assign(task, patch);
    this.events.tasks.set(id, { ...task });
    return { ...task };
  }

  startTask(id: string): MaintenanceTaskDto {
    const task = this.openTask(id);
    if (task.status !== 'SCHEDULED') throw new SimulationError('Task is already in progress', 409);
    const m = this.machine(task.machineId);
    if (m.status === 'MAINTENANCE') throw new SimulationError('Machine is already under maintenance', 409);
    const def = this.def(task.machineId);
    this.clear(`fault:${def.id}`);
    this.clear(`warn:${def.id}`);
    task.status = 'IN_PROGRESS';
    task.startedAt = this.state.t;
    m.taskId = id;
    m.until = this.state.t + task.durationMin;
    this.setStatus(def, 'MAINTENANCE', task.title);
    this.events.tasks.set(id, { ...task });
    return { ...task };
  }

  completeTask(id: string): void {
    const task = this.openTask(id);
    if (task.status !== 'IN_PROGRESS') throw new SimulationError('Task has not started', 409);
    this.restore(this.def(task.machineId));
  }

  cancelTask(id: string): void {
    const task = this.openTask(id);
    if (task.status !== 'SCHEDULED') throw new SimulationError('Only scheduled tasks can be cancelled', 409);
    task.status = 'CANCELLED';
    this.events.tasks.set(id, { ...task });
    delete this.state.tasks[id];
  }

  private openTask(id: string): MaintenanceTaskDto {
    const task = this.state.tasks[id];
    if (!task) throw new SimulationError('Maintenance task is not open', 404);
    return task;
  }

  private updateTasks(): void {
    for (const task of Object.values(this.state.tasks)) {
      const st = this.machine(task.machineId).status;
      if (
        task.status === 'SCHEDULED' &&
        task.autoStart &&
        task.dueMinute <= this.state.t &&
        st !== 'MAINTENANCE' &&
        // A machine an operator has stopped stays stopped: its maintenance waits until it is started again.
        st !== 'PAUSED'
      ) {
        this.startTask(task.id);
      }
    }
  }

  // ---------------------------------------------------------------- scenarios

  applyScenario(id: string, name: string, params: Record<string, number | string>): void {
    this.clearScenario();
    const s = this.state;
    const until = s.t + Number(params['durationMin']);
    const breakMachines = (stageId: string) =>
      (machinesByStage.get(stageId) ?? []).slice(0, Number(params['count'])).forEach((def) => {
        const st = this.machine(def.id).status;
        // Nor does a scenario break a machine somebody has paused: it stays as the operator left it.
        if (st === 'MAINTENANCE' || st === 'PAUSED') return;
        if (st === 'FAULT') this.restore(def);
        this.fault(def, 0, until, true);
      });
    const add = (mod: Modifier) => s.mods.push(mod);
    switch (id) {
      case 'weaving-failure':
        breakMachines('wvg-weave');
        break;
      case 'dyeing-downtime':
        breakMachines('dye-dye');
        break;
      case 'slider-failure':
        breakMachines('sld-assy');
        break;
      case 'coil-bottleneck':
        add({ kind: 'stageRate', stageIds: ['col-form'], factor: Number(params['ratePct']) / 100, until });
        break;
      case 'packing-congestion':
        add({ kind: 'stageRate', stageIds: ['pck-pack'], factor: Number(params['ratePct']) / 100, until });
        break;
      case 'warehouse-delay':
        add({
          kind: 'crane',
          warehouseId: String(params['warehouseId']),
          factor: Number(params['slowdown']),
          until,
        });
        break;
      case 'transport-interruption':
        add({ kind: 'transport', factor: Number(params['ratePct']) / 100, until });
        break;
      case 'demand-increase':
        add({ kind: 'demand', factor: 1 + Number(params['demandPct']) / 100, until });
        break;
      case 'material-shortage': {
        const itemId = String(params['itemId']);
        add({ kind: 'noSupply', itemId, until });
        const rt = s.warehouses['WH1']!;
        rt.receiving[itemId] = 0;
        for (const id of this.flow.f.dock[itemId]?.splice(0) ?? []) this.flow.remove(id);
        const stored = rt.slots.flatMap((x, i) => (x?.item === itemId ? [i] : []));
        const keep = Math.round(stored.length * (Number(params['stockPct']) / 100));
        for (const i of stored.slice(keep)) {
          this.flow.remove(rt.slots[i]!.batch);
          rt.slots[i] = null;
        }
        break;
      }
      default:
        throw new SimulationError(`Unknown scenario ${id}`, 404);
    }
    s.scenario = { id, name, endsAt: until };
  }

  clearScenario(): void {
    const s = this.state;
    s.mods = [];
    s.scenario = null;
    for (const def of MACHINES) {
      const m = this.machine(def.id);
      if (m.scenarioFault && m.status === 'FAULT') this.restore(def);
    }
  }

  private expireModifiers(): void {
    const s = this.state;
    s.mods = s.mods.filter((m) => m.until > s.t);
    if (s.scenario && s.scenario.endsAt <= s.t) s.scenario = null;
  }

  // ---------------------------------------------------------------- read models

  /** Rolling-window counters (last 60 simulated minutes). */
  window(id: string, buckets = WINDOW_BUCKETS): Counters {
    const m = this.machine(id);
    const c = newCounters();
    for (const b of m.win.slice(-buckets)) addCounters(c, b);
    addCounters(c, m.cur);
    return c;
  }

  private departmentAchievement(departmentId: string, buckets: number): number {
    const d = departmentById.get(departmentId)!;
    let output = 0;
    let target = 0;
    for (const m of machinesByDept.get(departmentId)!) {
      if (m.stageId !== d.outputStage) continue;
      const c = this.window(m.id, buckets);
      output += c.good;
      target += m.targetRate * this.windowMinutes(m.id, buckets);
    }
    return safeDiv(output, target);
  }

  private windowMinutes(id: string, buckets = WINDOW_BUCKETS): number {
    const open = this.state.t % BUCKET_MIN;
    return Math.min(buckets, this.machine(id).win.length) * BUCKET_MIN + open;
  }

  kpis(machines: readonly MachineDef[], headlineDepartment: string | null): KpiSet {
    const producing = machines.filter((m) => m.stageId !== 'wh');
    const dept = headlineDepartment ? departmentById.get(headlineDepartment)! : null;
    const outputs = dept
      ? (machinesByDept.get(dept.id) ?? []).filter((m) => m.stageId === dept.outputStage)
      : producing;
    let output = 0;
    let target = 0;
    let rate = 0;
    for (const m of outputs) {
      output += this.window(m.id).good;
      target += m.targetRate * this.windowMinutes(m.id);
      rate += this.machine(m.id).rate;
    }
    let downtimeMin = 0;
    let energyKwh = 0;
    for (const m of machines) {
      const c = this.window(m.id);
      downtimeMin += c.downtime;
      energyKwh += c.energy;
    }
    const oee = aggregateOee(
      producing.map((m) => {
        const c = this.window(m.id);
        return {
          plannedMin: c.planned,
          operatingMin: c.operating,
          idealCycleMin: 1 / m.idealRate,
          totalCount: c.total,
          goodCount: c.good,
        };
      }),
    );
    const ids = new Set(machines.map((m) => m.id));
    const depts = new Set(machines.map((m) => m.departmentId));
    const busy = machines.filter((m) => ['RUNNING', 'WARNING'].includes(this.machine(m.id).status)).length;
    return {
      unit: dept?.unit ?? outputs[0]?.unit ?? '',
      rate,
      output,
      target,
      achievement: safeDiv(output, target),
      ...oee,
      defectRate: oee.quality > 0 ? 1 - oee.quality : 0,
      downtimeMin,
      energyKwh,
      utilization: safeDiv(busy, machines.length),
      activeAlarms: Object.values(this.state.alarms).filter((a) =>
        a.machineId ? ids.has(a.machineId) : depts.has(a.departmentId),
      ).length,
    };
  }

  /** Warehouse item of a stored pallet, or of one on the crane. */
  itemOfBatch(id: string): WarehouseItemDef | undefined {
    for (const w of WAREHOUSES) {
      const rt = this.state.warehouses[w.id]!;
      const item = rt.current?.batch === id ? rt.current.itemId : rt.slots.find((x) => x?.batch === id)?.item;
      if (item) return w.items.find((i) => i.id === item);
    }
    return undefined;
  }

  /** Unshipped demand beyond the pallet currently being accumulated. */
  backlog(): number {
    let n = 0;
    for (const w of WAREHOUSES) {
      for (const item of w.items) {
        if (item.sink.kind === 'shipping')
          n += Math.max(0, this.state.owed[item.sink.productId]! - item.palletQty);
      }
    }
    return n;
  }

  machineLive(id: string): MachineLive {
    const def = this.def(id);
    const m = this.machine(id);
    const job = this.flow.job(id);
    const c = this.window(id);
    const oee = aggregateOee([
      {
        plannedMin: c.planned,
        operatingMin: c.operating,
        idealCycleMin: 1 / def.idealRate,
        totalCount: c.total,
        goodCount: c.good,
      },
    ]);
    return {
      status: m.status,
      reason: m.reason,
      rate: m.rate,
      temperature: m.temperature,
      vibration: m.vibration,
      power: m.power,
      health: m.health,
      ...oee,
      goodToday: m.day.good,
      totalToday: m.day.total,
      downtimeToday: m.day.downtime,
      energyToday: m.day.energy,
      lastMaintenance: m.lastMaintenance,
      batch: def.type === 'dyeing' ? (job ? job.done / job.qty : 0) : null,
      alarms: Object.values(this.state.alarms).filter((a) => a.machineId === id).length,
    };
  }

  live(control: { running: boolean; speed: number }, trendPoints: number): LiveState {
    const s = this.state;
    return {
      t: s.t,
      simTime: simTimeToIso(s.t),
      running: control.running,
      speed: control.speed,
      machines: Object.fromEntries(MACHINES.map((m) => [m.id, this.machineLive(m.id)])),
      buffers: { ...s.buffers },
      warehouses: WAREHOUSES.map((w) => {
        const rt = s.warehouses[w.id]!;
        const index = new Map(w.items.map((x, i) => [x.id, i]));
        return {
          id: w.id,
          machineId: w.machineId,
          slots: rt.slots.map((x) => (x ? (index.get(x.item) ?? -1) : -1)),
          total: rt.slots.length,
          occupied: rt.slots.filter((x) => x !== null).length,
          queue: rt.queue + (rt.current ? 1 : 0),
          inboundToday: rt.inboundToday,
          outboundToday: rt.outboundToday,
          items: w.items.map((item) => ({
            id: item.id,
            pallets: palletCount(rt, item.id),
            quantity: rt.slots.reduce((q, x) => q + (x?.item === item.id ? x.qty : 0), 0),
            inTransit:
              rt.arrivals.filter((a) => a.itemId === item.id).reduce((n, a) => n + a.pallets, 0) +
              (rt.receiving[item.id] ?? 0),
          })),
          crane: {
            busy: rt.current !== null,
            slot: rt.current?.slot ?? rt.lastSlot,
            direction: rt.current?.direction ?? null,
            itemId: rt.current?.itemId ?? null,
            progress: rt.current ? 1 - rt.current.remaining / w.cycleMin : 1,
            start: rt.atStation ? null : rt.lastSlot,
            move: rt.inboundToday + rt.outboundToday,
          },
          recent: rt.recent,
        };
      }),
      kpis: s.show
        ? { site: NO_KPIS, buildings: {}, departments: {} }
        : {
            site: this.kpis(MACHINES, HEADLINE_DEPARTMENT['site']!),
            buildings: Object.fromEntries(
              BUILDINGS.map((b) => [
                b.id,
                this.kpis(
                  MACHINES.filter((m) => m.buildingId === b.id),
                  HEADLINE_DEPARTMENT[b.id]!,
                ),
              ]),
            ),
            departments: Object.fromEntries(
              DEPARTMENTS.map((d) => [
                d.id,
                this.kpis(machinesByDept.get(d.id)!, d.outputStage ? d.id : null),
              ]),
            ),
          },
      alarms: Object.values(s.alarms),
      demand: {
        ratePerMin: BASE_DEMAND * this.demandFactor(),
        backlog: this.backlog(),
        shippedToday: s.shippedToday,
      },
      scenario: s.scenario,
      flow: flowLive(this),
      trend: s.trend.slice(-trendPoints),
    };
  }
}

/** The visual simulation is not for managing: performance figures are neither worked out nor sent. */
const NO_KPIS: KpiSet = {
  unit: '',
  rate: 0,
  output: 0,
  target: 0,
  achievement: 0,
  availability: 0,
  performance: 0,
  quality: 0,
  oee: 0,
  defectRate: 0,
  downtimeMin: 0,
  energyKwh: 0,
  utilization: 0,
  activeAlarms: 0,
};

function palletCount(rt: WarehouseRt, itemId: string): number {
  let n = 0;
  for (const x of rt.slots) if (x?.item === itemId) n++;
  return n;
}

function pickFreeSlot(rt: WarehouseRt): number {
  const free = rt.slots.flatMap((x, i) => (x === null ? [i] : []));
  if (free.length === 0) return -1;
  const r = nextRandom(rt.rng);
  rt.rng = r.state;
  return free[Math.floor(r.value * free.length)]!;
}

export { HEADLINE_DEPARTMENT };

/**
 * Production balance: per department, what it makes against what it could make and what the departments after it
 * could use, and how its inputs and outputs stand. Read only: nothing here changes the simulation, and every figure
 * is taken from it.
 */
import {
  BASE_DEMAND,
  type BalanceFlag,
  type BalanceInput,
  type BalanceLive,
  bufferById,
  DEPARTMENTS,
  type DependencyLive,
  MACHINES,
  PRODUCTS,
  safeDiv,
  slotCount,
  STAGES,
  stageById,
  WAREHOUSES,
} from '../index';
import type { SimulationEngine } from './engine';
import { isDown, SHORTAGE_SOON_MIN } from './flow-view';
import { BUCKET_MIN, WINDOW_BUCKETS } from './state';

const fmtRate = (n: number) => (n < 10 ? n.toFixed(1) : Math.round(n).toString());
const sumBy = <T>(list: readonly T[], f: (x: T) => number) => list.reduce((n, x) => n + f(x), 0);

/** Share of a department's machines that must wait before it counts as starved or blocked. */
const IDLE_SHARE = 1 / 3;
/** Minutes a machine has to be idle before it counts. */
const IDLE_MIN = 3;
/** Output buffers this full mean work in progress piles up. */
const FULL = 0.85;
/** Capacity below this share of what follows could use is too little. */
const SHORT = 0.9;
/** Running at this share of capacity or more is running flat out. */
const FLAT_OUT = 0.8;

const mixOf = new Map<string, number>(PRODUCTS.map((p) => [p.id, p.mix]));
const machinesOf = new Map(DEPARTMENTS.map((d) => [d.id, MACHINES.filter((m) => m.departmentId === d.id)]));

/** Where a buffer's contents go next: past a warehouse, to the buffer the warehouse feeds, or to shipping. */
const nextOf = new Map(
  WAREHOUSES.flatMap((w) =>
    w.items.flatMap((i) =>
      i.source.kind === 'buffer'
        ? [[i.source.buffer, i.sink.kind === 'buffer' ? i.sink.buffer : `ship:${i.sink.productId}`] as const]
        : [],
    ),
  ),
);
const storedFrom = new Map(
  WAREHOUSES.flatMap((w) =>
    w.items.flatMap((i) => (i.source.kind === 'buffer' ? [[i.source.buffer, { w, item: i }] as const] : [])),
  ),
);

/** Buffers a department takes from others: inputs of its stages that none of its stages make. */
function inputsOf(departmentId: string): string[] {
  const stages = new Set(machinesOf.get(departmentId)!.map((m) => m.stageId));
  const made = new Set(STAGES.filter((s) => stages.has(s.id)).flatMap((s) => s.recipes.map((r) => r.output)));
  const used = STAGES.filter((s) => stages.has(s.id)).flatMap((s) =>
    s.recipes.flatMap((r) => r.inputs.map((i) => i.buffer)),
  );
  return [...new Set(used)].filter((b) => !made.has(b));
}
const inputsByDept = new Map(DEPARTMENTS.map((d) => [d.id, inputsOf(d.id)]));

/** Output per minute of the machines in working order that a department has at a stage. */
function ownCapacity(e: SimulationEngine, departmentId: string, stageId: string): number {
  return sumBy(
    machinesOf.get(departmentId)!.filter((m) => m.stageId === stageId && !isDown(e.machine(m.id).status)),
    (m) => m.idealRate,
  );
}

/**
 * What a department can make of a stage's output, given its own stages before it: no more than the slowest of them
 * lets through, counted in units of this stage's output.
 */
function chainCapacity(e: SimulationEngine, departmentId: string, stageId: string, depth = 0): number {
  let cap = ownCapacity(e, departmentId, stageId);
  const stage = stageById.get(stageId)!;
  const weights = sumBy(stage.recipes, (r) => r.weight);
  const perUnit = new Map<string, number>();
  for (const r of stage.recipes)
    for (const i of r.inputs)
      perUnit.set(i.buffer, (perUnit.get(i.buffer) ?? 0) + (i.perUnit * r.weight) / weights);
  if (depth > 12) return cap;
  for (const [buffer, per] of perUnit) {
    const maker = STAGES.find(
      (s) =>
        s.recipes.some((r) => r.output === buffer) &&
        machinesOf.get(departmentId)!.some((m) => m.stageId === s.id),
    );
    if (maker && per > 0) cap = Math.min(cap, chainCapacity(e, departmentId, maker.id, depth + 1) / per);
  }
  return cap;
}

function windowMinutes(e: SimulationEngine, id: string): number {
  return Math.min(WINDOW_BUCKETS, e.machine(id).win.length) * BUCKET_MIN + (e.state.t % BUCKET_MIN);
}

/** Output per minute of a stage's machines in working order. */
function stageCapacity(e: SimulationEngine, stageId: string): number {
  return sumBy(
    MACHINES.filter((m) => m.stageId === stageId && !isDown(e.machine(m.id).status)),
    (m) => m.idealRate,
  );
}

/** How much of a buffer the stages that use it could take per minute, running at capacity. */
function useOf(e: SimulationEngine, buffer: string): number {
  if (buffer.startsWith('ship:')) {
    const p = PRODUCTS.find((x) => `ship:${x.id}` === buffer)!;
    return BASE_DEMAND * e.demandFactor() * p.mix;
  }
  let use = 0;
  for (const s of STAGES) {
    const weights = sumBy(s.recipes, (r) => r.weight);
    for (const r of s.recipes)
      for (const i of r.inputs)
        if (i.buffer === buffer) use += stageCapacity(e, s.id) * safeDiv(r.weight, weights) * i.perUnit;
  }
  return use;
}

function productionBalance(
  e: SimulationEngine,
  departmentId: string,
  outputStage: string,
  deps: ReadonlyMap<string, DependencyLive>,
): BalanceLive {
  const all = machinesOf.get(departmentId)!;
  const making = all.filter((m) => m.stageId === outputStage);
  const stage = stageById.get(outputStage)!;
  const outputs = [...new Set(stage.recipes.map((r) => r.output))];

  const outputRate = sumBy(making, (m) => safeDiv(e.window(m.id).good, windowMinutes(e, m.id)));
  const capacity = chainCapacity(e, departmentId, outputStage);
  // Departments that share a stage share what follows it, in proportion to what they can make there.
  const share = safeDiv(ownCapacity(e, departmentId, outputStage), stageCapacity(e, outputStage));
  const demand = sumBy(outputs, (b) => useOf(e, nextOf.get(b) ?? b)) * share;

  let inventory = 0;
  for (const b of outputs) {
    inventory += e.flow.level(b) + e.flow.inTransit(b);
    const stored = storedFrom.get(b);
    if (stored) {
      const rt = e.state.warehouses[stored.w.id]!;
      inventory += sumBy(rt.slots, (x) => (x?.item === stored.item.id ? x.qty : 0));
      const line = nextOf.get(b)!;
      if (!line.startsWith('ship:')) inventory += e.flow.level(line) + e.flow.inTransit(line);
    }
  }
  inventory *= share;
  const bufferUse = safeDiv(
    sumBy(outputs, (b) => e.flow.level(b)),
    sumBy(outputs, (b) => bufferById.get(b)!.capacity),
  );

  const inputs: BalanceInput[] = inputsByDept.get(departmentId)!.map((b) => {
    const d = deps.get(b)!;
    return {
      buffer: b,
      name: d.name,
      unit: d.unit,
      level: d.level,
      inRate: d.inRate,
      outRate: d.outRate,
      shortageMin: d.shortageMin,
    };
  });
  return finish(e, departmentId, all, {
    unit: making[0]!.unit,
    outputRate,
    capacity,
    demand,
    inventory,
    bufferUse,
    inputs,
  });
}

function warehouseBalance(
  e: SimulationEngine,
  w: (typeof WAREHOUSES)[number],
  deps: ReadonlyMap<string, DependencyLive>,
): BalanceLive {
  const rt = e.state.warehouses[w.id]!;
  const m = e.machine(w.machineId);
  const all = machinesOf.get(w.id)!;
  const up = !isDown(m.status);
  // What it hands out: line-side buffers it keeps stocked. Finished goods go to shipping instead.
  const lines = w.items.flatMap((i) => (i.sink.kind === 'buffer' ? [i.sink.buffer] : []));
  // Out of stock: nothing stored for a line that already wants more.
  const out = w.items.filter(
    (i) =>
      i.sink.kind === 'buffer' &&
      !rt.slots.some((x) => x?.item === i.id) &&
      e.flow.level(i.sink.buffer) + e.flow.inTransit(i.sink.buffer) < i.sink.reorderPoint,
  );
  const inputs: BalanceInput[] = lines.map((b) => {
    const d = deps.get(b)!;
    return {
      buffer: b,
      name: d.name,
      unit: d.unit,
      level: d.level,
      inRate: d.inRate,
      outRate: d.outRate,
      shortageMin: d.shortageMin,
    };
  });
  const stored = rt.slots.filter((x) => x !== null).length;
  const b = finish(e, w.id, all, {
    unit: 'mov',
    outputRate: safeDiv(e.window(w.machineId).good, windowMinutes(e, w.machineId)),
    capacity: up ? 1 / w.cycleMin : 0,
    demand: null,
    inventory: stored,
    bufferUse: safeDiv(stored, slotCount(w)),
    inputs,
  });
  const held = rt.slots.some((x) => x !== null);
  if (out.length > 0) {
    // Nothing stored, yet the lines are not short: what is made goes to them at once.
    const parts = out.map((i) => {
      if (i.source.kind !== 'buffer' || i.sink.kind !== 'buffer') return i.name;
      const made = deps.get(i.source.buffer)!.inRate;
      const used = deps.get(i.sink.buffer)!.outRate;
      return `${i.name} (made ${fmtRate(made)}, used ${fmtRate(used)} ${i.unit}/min)`;
    });
    const starving = out.some((i) => i.sink.kind === 'buffer' && deps.get(i.sink.buffer)!.waiting.length > 0);
    b.stockNote = starving
      ? `None ${held ? 'of these ' : ''}in stock and machines wait: ${parts.join('; ')}.`
      : `${held ? 'None of these' : 'No stock'} held, because every pallet goes to the line as soon as it is stored: ${parts.join('; ')}.`;
    if (b.flags.length === 0) {
      if (starving) b.flags.push('SHORTAGE');
      b.note = b.stockNote;
    }
  }
  // Finished goods: orders that wait take every pallet there is.
  const sold = w.items.filter(
    (i) =>
      i.sink.kind === 'shipping' &&
      !rt.slots.some((x) => x?.item === i.id) &&
      e.state.owed[i.sink.productId]! >= i.palletQty,
  );
  if (sold.length > 0) {
    const packed = sumBy(sold, (i) => (i.source.kind === 'buffer' ? deps.get(i.source.buffer)!.inRate : 0));
    const ordered = sumBy(sold, (i) =>
      i.sink.kind === 'shipping' ? BASE_DEMAND * e.demandFactor() * mixOf.get(i.sink.productId)! : 0,
    );
    const late = sumBy(sold, (i) => (i.sink.kind === 'shipping' ? e.state.owed[i.sink.productId]! : 0));
    b.stockNote = `${held ? `No ${sold.map((i) => i.name).join(' or ')}` : 'No stock'} held: ${Math.round(late).toLocaleString('en-US')} zippers on order are not shipped yet, so every pallet leaves as soon as it is stored. Packed ${fmtRate(packed)}, ordered ${fmtRate(ordered)} pcs/min.`;
    if (b.flags.length === 0) b.note = b.stockNote;
  }
  return b;
}

type Figures = Pick<
  BalanceLive,
  'unit' | 'outputRate' | 'capacity' | 'demand' | 'inventory' | 'bufferUse' | 'inputs'
>;

/** Machine waiting, shortages, flags and the sentence that sums them up. */
function finish(
  e: SimulationEngine,
  departmentId: string,
  all: readonly (typeof MACHINES)[number][],
  f: Figures,
): BalanceLive {
  const idle = (kind: 'starved' | 'blocked') =>
    all.filter((m) => {
      const rt = e.machine(m.id);
      return rt.status === 'IDLE' && rt.idleKind === kind && e.state.t - rt.statusSince >= IDLE_MIN;
    });
  const starved = idle('starved');
  const blocked = idle('blocked');
  const waitingMin = Math.max(
    0,
    ...[...starved, ...blocked].map((m) => e.state.t - e.machine(m.id).statusSince),
  );
  const times = f.inputs.flatMap((i) => (i.shortageMin === null ? [] : [i.shortageMin]));
  const shortageMin = times.length > 0 ? Math.min(...times) : null;

  const flags: BalanceFlag[] = [];
  let note = `Makes ${fmtRate(f.outputRate)} of a possible ${fmtRate(f.capacity)} ${f.unit}/min.`;
  const short = f.demand !== null && f.demand > 0 && f.capacity < f.demand * SHORT;
  if (short) {
    // Flat out, it holds up what follows; otherwise it could not keep up even if it were.
    flags.push(f.outputRate >= f.capacity * FLAT_OUT ? 'BOTTLENECK' : 'UNDER_CAPACITY');
    const down = all.filter((m) => isDown(e.machine(m.id).status));
    const can = `an make ${fmtRate(f.capacity)} ${f.unit}/min now; what follows could use ${fmtRate(f.demand!)}.`;
    note = down.length > 0 ? `${down.length} of ${all.length} machines stopped. It c${can}` : `C${can}`;
  }
  if (all.length > 0 && starved.length >= all.length * IDLE_SHARE) {
    flags.push('STARVED');
    const scarce = [...f.inputs].sort((a, b) => (a.shortageMin ?? Infinity) - (b.shortageMin ?? Infinity))[0];
    note = `${starved.length} of ${all.length} machines wait for material${scarce ? ` (${scarce.name})` : ''}.`;
  }
  if (all.length > 0 && blocked.length >= all.length * IDLE_SHARE) {
    flags.push('BLOCKED');
    note = `${blocked.length} of ${all.length} machines cannot put their output down.`;
  }
  if (f.bufferUse >= FULL) {
    flags.push('EXCESS_WIP');
    if (!flags.includes('BLOCKED'))
      note = `Its output piles up: ${Math.round(f.bufferUse * 100)}% of the space after it is taken.`;
  }
  if (shortageMin !== null && shortageMin <= SHORTAGE_SOON_MIN) {
    flags.push('SHORTAGE');
    const first = f.inputs.find((i) => i.shortageMin === shortageMin)!;
    if (!flags.includes('STARVED'))
      note =
        shortageMin === 0
          ? `${first.name} has run out.`
          : `${first.name} runs out in about ${Math.max(1, Math.round(shortageMin))} min at present rates.`;
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return {
    departmentId,
    unit: f.unit,
    outputRate: r2(f.outputRate),
    capacity: r2(f.capacity),
    demand: f.demand === null ? null : r2(f.demand),
    inventory: Math.round(f.inventory),
    bufferUse: r2(f.bufferUse),
    inputs: f.inputs.map((i) => ({
      ...i,
      level: r2(i.level),
      inRate: r2(i.inRate),
      outRate: r2(i.outRate),
      shortageMin: i.shortageMin === null ? null : r2(i.shortageMin),
    })),
    machines: all.length,
    starved: starved.length,
    blocked: blocked.length,
    waitingMin: r2(waitingMin),
    shortageMin: shortageMin === null ? null : r2(shortageMin),
    flags,
    note,
    stockNote: null,
  };
}

/** Balance of every department, in the order the plant lists them. */
export function balance(e: SimulationEngine, deps: readonly DependencyLive[]): BalanceLive[] {
  const byBuffer = new Map(deps.map((d) => [d.buffer, d]));
  return DEPARTMENTS.map((d) => {
    const w = WAREHOUSES.find((x) => x.id === d.id);
    if (w) return warehouseBalance(e, w, byBuffer);
    return productionBalance(e, d.id, d.outputStage!, byBuffer);
  });
}

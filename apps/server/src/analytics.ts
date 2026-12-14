import {
  aggregateOee,
  type AnalyticsDto,
  buildingById,
  departmentById,
  DEPARTMENTS,
  LINES,
  MACHINE_STATUSES,
  machineById,
  MACHINES,
  type MachineDef,
  type MachineStatus,
  safeDiv,
  STAGES,
} from '@twin/shared';
import type { Db } from './db';
import { HEADLINE_DEPARTMENT, SimulationError } from '@twin/shared/engine/engine';
import { BUCKET_MIN } from '@twin/shared/engine/state';
import type { Runtime } from './runtime';

interface Scope {
  name: string;
  machines: MachineDef[];
  /** Machines whose good count is the headline output. */
  outputs: MachineDef[];
}

const departmentOutputs = (id: string) => {
  const d = departmentById.get(id)!;
  return MACHINES.filter((m) => m.departmentId === id && m.stageId === d.outputStage);
};

export function resolveScope(type: string, id: string): Scope {
  switch (type) {
    case 'site':
      return {
        name: 'Entire factory',
        machines: MACHINES,
        outputs: departmentOutputs(HEADLINE_DEPARTMENT['site']!),
      };
    case 'building': {
      const b = buildingById.get(id);
      if (!b) break;
      return {
        name: b.name,
        machines: MACHINES.filter((m) => m.buildingId === id),
        outputs: departmentOutputs(HEADLINE_DEPARTMENT[id]!),
      };
    }
    case 'department': {
      const d = departmentById.get(id);
      if (!d) break;
      const machines = MACHINES.filter((m) => m.departmentId === id);
      return { name: d.name, machines, outputs: d.outputStage ? departmentOutputs(id) : machines };
    }
    case 'line': {
      const l = LINES.find((x) => x.id === id);
      if (!l) break;
      const machines = MACHINES.filter((m) => m.lineId === id);
      // STAGES runs downstream -> upstream, so the first match is the line's last stage.
      const lastStage = STAGES.find((s) => machines.some((m) => m.stageId === s.id))?.id;
      return {
        name: l.name,
        machines,
        outputs: lastStage ? machines.filter((m) => m.stageId === lastStage) : machines,
      };
    }
    case 'machine': {
      const m = machineById.get(id);
      if (!m) break;
      return { name: m.name, machines: [m], outputs: [m] };
    }
  }
  throw new SimulationError(`Unknown scope ${type}/${id}`, 404);
}

interface Row {
  slot: number | bigint;
  machineId: string;
  planned: number;
  operating: number;
  downtime: number;
  total: number;
  good: number;
  energy: number;
}

const oeeInput = (r: Row) => ({
  plannedMin: r.planned,
  operatingMin: r.operating,
  idealCycleMin: 1 / machineById.get(r.machineId)!.idealRate,
  totalCount: r.total,
  goodCount: r.good,
});

const sumBy = <T>(list: T[], f: (x: T) => number) => list.reduce((n, x) => n + f(x), 0);

export async function analytics(
  runtime: Runtime,
  db: Db,
  type: string,
  id: string,
  rangeMin: number,
): Promise<AnalyticsDto> {
  const scope = resolveScope(type, id);
  const engine = runtime.engine;
  const now = engine.state.t;
  const step = rangeMin <= 120 ? BUCKET_MIN : rangeMin <= 480 ? 15 : 30;
  const end = Math.floor(now / BUCKET_MIN) * BUCKET_MIN;
  const from = Math.max(0, end - rangeMin);

  // Bucket rows are stamped with their end time, hence the half-open (from, end] interval.
  const all = await db.$queryRaw<Row[]>`
    SELECT CAST((simMinute - ${from} - 0.001) / ${step} AS INTEGER) AS slot, machineId,
           SUM(plannedMin) AS planned, SUM(operatingMin) AS operating, SUM(downtimeMin) AS downtime,
           SUM(totalCount) AS total, SUM(goodCount) AS good, SUM(energyKwh) AS energy
    FROM ProductionRecord WHERE simMinute > ${from} AND simMinute <= ${end}
    GROUP BY slot, machineId`;

  const ids = new Set(scope.machines.map((m) => m.id));
  const outIds = new Set(scope.outputs.map((m) => m.id));
  const rows = all.filter((r) => ids.has(r.machineId)).map((r) => ({ ...r, slot: Number(r.slot) }));
  const producing = (r: Row) => machineById.get(r.machineId)!.stageId !== 'wh';
  const targetRate = sumBy(scope.outputs, (m) => m.targetRate);

  const slots = [...new Set(rows.map((r) => r.slot))].sort((a, b) => a - b);
  const series = slots.map((slot) => {
    const rs = rows.filter((r) => r.slot === slot);
    const oee = aggregateOee(rs.filter(producing).map(oeeInput));
    const t = Math.min(end, from + (slot + 1) * step);
    return {
      t,
      output: sumBy(
        rs.filter((r) => outIds.has(r.machineId)),
        (r) => r.good,
      ),
      target: targetRate * (t - from - slot * step),
      ...oee,
      energy: sumBy(rs, (r) => r.energy),
      defectRate: oee.quality > 0 ? 1 - oee.quality : 0,
    };
  });

  const span = end - from;
  const output = sumBy(series, (p) => p.output);
  const target = targetRate * span;
  const oee = aggregateOee(rows.filter(producing).map(oeeInput));
  const statusCounts = Object.fromEntries(MACHINE_STATUSES.map((s) => [s, 0])) as Record<
    MachineStatus,
    number
  >;
  for (const m of scope.machines) statusCounts[engine.machine(m.id).status]++;

  // Closed and open downtime events, clipped to the range.
  const closed = await db.downtimeEvent.findMany({
    where: {
      machineId: { in: [...ids] },
      startMinute: { lt: now },
      OR: [{ endMinute: null }, { endMinute: { gt: from } }],
    },
  });
  const events = new Map(closed.map((e) => [e.id, e]));
  for (const e of Object.values(engine.state.downtime)) if (ids.has(e.machineId)) events.set(e.id, e);
  const openIds = new Set(Object.values(engine.state.downtime).map((e) => e.id));
  const pareto = new Map<string, { minutes: number; events: number }>();
  for (const e of events.values()) {
    if (e.endMinute === null && !openIds.has(e.id)) continue;
    const minutes = Math.min(e.endMinute ?? now, now) - Math.max(e.startMinute, from);
    if (minutes <= 0) continue;
    const p = pareto.get(e.category) ?? { minutes: 0, events: 0 };
    p.minutes += minutes;
    p.events += 1;
    pareto.set(e.category, p);
  }

  const groups =
    type === 'site' || type === 'building'
      ? DEPARTMENTS.filter((d) => d.outputStage && scope.machines.some((m) => m.departmentId === d.id)).map(
          (d) => ({
            id: d.id,
            name: d.short,
            unit: d.unit,
            machines: departmentOutputs(d.id),
          }),
        )
      : scope.machines.map((m) => ({ id: m.id, name: m.id, unit: m.unit, machines: [m] }));

  const alarms = Object.values(engine.state.alarms);
  const depts = new Set(scope.machines.map((m) => m.departmentId));
  return {
    scope: { type, id, name: scope.name },
    rangeMin: span,
    kpis: {
      unit: scope.outputs[0]?.unit ?? '',
      rate: sumBy(scope.outputs, (m) => engine.machine(m.id).rate),
      output,
      target,
      achievement: safeDiv(output, target),
      ...oee,
      defectRate: oee.quality > 0 ? 1 - oee.quality : 0,
      downtimeMin: sumBy(rows, (r) => r.downtime),
      energyKwh: sumBy(rows, (r) => r.energy),
      utilization: safeDiv(statusCounts.RUNNING + statusCounts.WARNING, scope.machines.length),
      activeAlarms: alarms.filter((a) =>
        a.machineId
          ? ids.has(a.machineId)
          : type !== 'machine' && type !== 'line' && depts.has(a.departmentId),
      ).length,
    },
    series,
    downtime: [...pareto].map(([category, v]) => ({ category, ...v })).sort((a, b) => b.minutes - a.minutes),
    statusCounts,
    byDepartment: groups.map((g) => {
      const gids = new Set(g.machines.map((m) => m.id));
      const out = sumBy(
        rows.filter((r) => gids.has(r.machineId)),
        (r) => r.good,
      );
      const tgt = sumBy(g.machines, (m) => m.targetRate) * span;
      return {
        id: g.id,
        name: g.name,
        unit: g.unit,
        output: out,
        target: tgt,
        achievement: safeDiv(out, tgt),
      };
    }),
  };
}

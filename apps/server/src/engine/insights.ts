import {
  aggregateOee,
  bufferById,
  DEPARTMENTS,
  type Insight,
  MACHINES,
  type MachineDef,
  PROFILES,
  safeDiv,
  type Severity,
  STAGES,
  WAREHOUSES,
} from '@twin/shared';
import type { SimulationEngine } from '@twin/shared/engine/engine';
import { addCounters, type Counters, newCounters } from '@twin/shared/engine/state';

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const sum = (list: Counters[]): Counters => {
  const c = newCounters();
  for (const x of list) addCounters(c, x);
  return c;
};
const oeeOf = (m: MachineDef, c: Counters) =>
  aggregateOee([
    {
      plannedMin: c.planned,
      operatingMin: c.operating,
      idealCycleMin: 1 / m.idealRate,
      totalCount: c.total,
      goodCount: c.good,
    },
  ]).oee;

const RANK: Record<Severity, number> = { CRITICAL: 0, WARNING: 1, INFO: 2 };

/** Local rule-based analytics over engine state. No external services. Every insight carries its evidence. */
export function generateInsights(engine: SimulationEngine): Insight[] {
  const out: Insight[] = [];
  const s = engine.state;
  const live = engine.live({ running: true, speed: 1 }, 1);
  const add = (i: Omit<Insight, 'id'>) =>
    out.push({ ...i, id: `${i.rule}:${i.machineIds[0] ?? i.departmentId ?? i.title}` });

  // 1. OEE decline: last 15 minutes against the 45 minutes before.
  for (const def of MACHINES) {
    if (def.stageId === 'wh') continue;
    const m = engine.machine(def.id);
    if (m.win.length < 8) continue;
    const recent = oeeOf(def, sum(m.win.slice(-3)));
    const before = oeeOf(def, sum(m.win.slice(0, -3)));
    if (before - recent > 0.2) {
      add({
        rule: 'oee-decline',
        title: `OEE falling on ${def.name}`,
        severity: before - recent > 0.5 ? 'CRITICAL' : 'WARNING',
        machineIds: [def.id],
        departmentId: def.departmentId,
        evidence: [
          `Last 15 min OEE ${pct(recent)}`,
          `Previous 45 min OEE ${pct(before)}`,
          `Current status ${m.status}${m.reason ? ` (${m.reason})` : ''}`,
        ],
        possibleCause:
          m.status === 'IDLE'
            ? 'The machine is healthy but waiting on material or downstream space.'
            : m.fault
              ? `Active condition: ${m.fault.text}.`
              : 'Recent stops or slow running in the last three buckets.',
        suggestion:
          m.status === 'IDLE'
            ? 'Check the neighbouring stage first; the cause is probably not this machine.'
            : 'Open the machine history and review the latest downtime events.',
      });
    }
  }

  // 2. Increasing downtime by department: last 30 minutes against the 30 before.
  for (const d of DEPARTMENTS) {
    const ms = MACHINES.filter((m) => m.departmentId === d.id);
    const last = ms.reduce((n, m) => n + sum(engine.machine(m.id).win.slice(-6)).downtime, 0);
    const prev = ms.reduce((n, m) => n + sum(engine.machine(m.id).win.slice(0, -6)).downtime, 0);
    if (last - prev >= 8) {
      const worst = ms.filter((m) => sum(engine.machine(m.id).win.slice(-6)).downtime > 0).map((m) => m.id);
      add({
        rule: 'downtime',
        title: `Downtime rising in ${d.name}`,
        severity: last >= 30 ? 'CRITICAL' : 'WARNING',
        machineIds: worst,
        departmentId: d.id,
        evidence: [
          `Fault time in last 30 min: ${last.toFixed(1)} machine-minutes`,
          `Previous 30 min: ${prev.toFixed(1)} machine-minutes`,
        ],
        possibleCause: `${worst.length} machine${worst.length === 1 ? '' : 's'} recorded fault time in the period.`,
        suggestion: 'Prioritise recovery of the listed equipment and check whether the fault mode repeats.',
      });
    }
  }

  // 3. Bottlenecks: a nearly full buffer in front of a working stage that cannot keep up.
  for (const stage of STAGES) {
    const ms = MACHINES.filter((m) => m.stageId === stage.id);
    const running = ms.filter((m) => ['RUNNING', 'WARNING'].includes(engine.machine(m.id).status));
    for (const input of stage.recipes[0]!.inputs) {
      const b = bufferById.get(input.buffer)!;
      const fedByStage = STAGES.some((x) => x.recipes.some((r) => r.output === b.id));
      const fill = safeDiv(s.buffers[b.id]!, b.capacity);
      const down = ms.length - running.length;
      if (fedByStage && fill > 0.9 && down > 0) {
        const upstream = STAGES.find((x) => x.recipes.some((r) => r.output === b.id))!;
        add({
          rule: 'bottleneck',
          title: `Bottleneck at ${stage.name}`,
          severity: running.length === 0 ? 'CRITICAL' : 'WARNING',
          machineIds: ms.filter((m) => !running.includes(m)).map((m) => m.id),
          departmentId: ms[0]!.departmentId,
          evidence: [
            `${b.name} buffer ${pct(fill)} full`,
            `${running.length} of ${ms.length} ${stage.name} machines running`,
          ],
          possibleCause: `${stage.name} capacity is below what ${upstream.name} supplies.`,
          suggestion: `Restore ${stage.name} capacity before increasing ${upstream.name} output.`,
        });
      }
    }
  }

  // 4. Material shortages: cover time of raw material stock, and starved machines.
  for (const w of WAREHOUSES) {
    const wl = live.warehouses.find((x) => x.id === w.id)!;
    for (const item of w.items) {
      if (item.source.kind !== 'supplier' || item.sink.kind !== 'buffer') continue;
      const bufferId = item.sink.buffer;
      const use = STAGES.filter((st) => st.recipes[0]!.inputs.some((i) => i.buffer === bufferId)).reduce(
        (n, st) => {
          const per = st.recipes[0]!.inputs.find((i) => i.buffer === bufferId)!.perUnit;
          return (
            n + MACHINES.filter((m) => m.stageId === st.id).reduce((q, m) => q + m.idealRate * 0.85 * per, 0)
          );
        },
        0,
      );
      const wi = wl.items.find((x) => x.id === item.id)!;
      const cover = safeDiv(wi.quantity + s.buffers[bufferId]!, use);
      if (cover < 150) {
        add({
          rule: 'shortage',
          title: `${item.name} stock is running low`,
          severity: cover < 60 ? 'CRITICAL' : 'WARNING',
          machineIds: [w.machineId],
          departmentId: w.id,
          evidence: [
            `Estimated cover ${cover.toFixed(0)} min at normal usage`,
            `${wi.pallets} pallets stored, ${wi.inTransit} on order or at receiving`,
          ],
          possibleCause:
            wi.inTransit > 0
              ? 'Replenishment is on the way but has not been put away.'
              : 'No replenishment is in progress.',
          suggestion: 'Confirm the next delivery and consider slowing the consuming line.',
        });
      }
    }
  }
  const starved = new Map<string, MachineDef[]>();
  for (const def of MACHINES) {
    const m = engine.machine(def.id);
    if (m.status === 'IDLE' && m.idleKind === 'starved' && s.t - m.statusSince >= 2) {
      const key = m.reason ?? '';
      starved.set(key, [...(starved.get(key) ?? []), def]);
    }
  }
  for (const [reason, defs] of starved) {
    add({
      rule: 'starved',
      title: `${defs.length} machine${defs.length === 1 ? '' : 's'} starved of material`,
      severity: 'WARNING',
      machineIds: defs.map((d) => d.id),
      departmentId: defs[0]!.departmentId,
      evidence: [
        reason,
        `Longest wait ${Math.max(...defs.map((d) => s.t - engine.machine(d.id).statusSince)).toFixed(1)} min`,
      ],
      possibleCause: 'The upstream stage or storage crane is not delivering fast enough.',
      suggestion: 'Trace the material upstream in the Process Flow view.',
    });
  }

  // 5. Abnormal sensor readings.
  for (const def of MACHINES) {
    const m = engine.machine(def.id);
    const p = PROFILES[def.type];
    const hot = m.temperature > p.warnTemp * 0.97;
    const shaking = m.vibration > p.warnVib * 0.97;
    if (hot || shaking) {
      add({
        rule: 'sensor',
        title: `Abnormal ${hot ? 'temperature' : 'vibration'} on ${def.name}`,
        severity: 'WARNING',
        machineIds: [def.id],
        departmentId: def.departmentId,
        evidence: hot
          ? [`Temperature ${m.temperature.toFixed(1)} °C`, `Warning limit ${p.warnTemp} °C`]
          : [`Vibration ${m.vibration.toFixed(2)} mm/s`, `Warning limit ${p.warnVib} mm/s`],
        possibleCause: p.warning.text + '.',
        suggestion: 'Schedule an inspection before the condition becomes a fault.',
      });
    }
  }

  // 6. High defect rates.
  for (const def of MACHINES) {
    if (def.stageId === 'wh') continue;
    const c = engine.window(def.id);
    const rate = c.total > 0 ? 1 - c.good / c.total : 0;
    if (c.total > 0 && rate > Math.max(0.018, PROFILES[def.type].defectRate * 2.6)) {
      add({
        rule: 'defects',
        title: `High defect rate on ${def.name}`,
        severity: rate > 0.04 ? 'CRITICAL' : 'WARNING',
        machineIds: [def.id],
        departmentId: def.departmentId,
        evidence: [
          `Defect rate ${pct(rate)} over the last hour`,
          `${(c.total - c.good).toFixed(0)} ${def.unit} rejected of ${c.total.toFixed(0)}`,
        ],
        possibleCause: 'Running in a warning condition, or reduced machine health.',
        suggestion: `Check machine health (${engine.machine(def.id).health.toFixed(0)}%) and recent warnings.`,
      });
    }
  }

  // 7. Warehouse congestion.
  for (const w of live.warehouses) {
    const fill = safeDiv(w.occupied, w.total);
    const def = WAREHOUSES.find((x) => x.id === w.id)!;
    if (w.queue >= 5 || fill > 0.92) {
      add({
        rule: 'warehouse',
        title: `Congestion at ${def.name}`,
        severity: w.queue >= 7 ? 'CRITICAL' : 'WARNING',
        machineIds: [w.machineId],
        departmentId: w.id,
        evidence: [
          `${w.queue} movements pending`,
          `${w.occupied} of ${w.total} locations occupied (${pct(fill)})`,
          `Crane status ${engine.machine(w.machineId).status}`,
        ],
        possibleCause:
          engine.machine(w.machineId).status === 'RUNNING'
            ? 'More movement requests than the crane can serve.'
            : 'The storage crane is not available.',
        suggestion: 'Recover the crane or reduce inbound movements.',
      });
    }
  }

  // 8. Declining health without planned maintenance.
  for (const def of MACHINES) {
    const m = engine.machine(def.id);
    const planned = Object.values(s.tasks).some((t) => t.machineId === def.id);
    if (m.health < 70 && !planned) {
      add({
        rule: 'health',
        title: `${def.name} has no maintenance planned`,
        severity: 'INFO',
        machineIds: [def.id],
        departmentId: def.departmentId,
        evidence: [`Machine health ${m.health.toFixed(0)}%`, 'No open maintenance task'],
        possibleCause: 'Normal wear since the last service.',
        suggestion: 'Create a preventive maintenance task.',
      });
    }
  }

  return out.sort((a, b) => RANK[a.severity] - RANK[b.severity] || a.id.localeCompare(b.id));
}

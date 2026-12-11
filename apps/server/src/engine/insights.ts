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
import type { SimulationEngine } from './engine';
import { addCounters, type Counters, newCounters } from './state';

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
}

import {
  aggregateOee,
  DEPARTMENTS,
  MACHINES,
  normalizeParams,
  scenarioById,
  type ScenarioResult,
  type ScenarioResultSide,
} from '@twin/shared';
import { SimulationEngine, SimulationError } from '@twin/shared/engine/engine';
import { BUCKET_MIN, type Counters } from '@twin/shared/engine/state';

const SERIES_STEP = 15;

/**
 * Runs the present state forward twice, with and without the scenario. Both runs share every machine's
 * random stream, so differences come from the scenario and not from luck.
 */
export function compareScenario(
  live: SimulationEngine,
  scenarioId: string,
  input: Record<string, unknown>,
): ScenarioResult {
  const def = scenarioById.get(scenarioId);
  if (!def) throw new SimulationError(`Unknown scenario ${scenarioId}`, 404);
  const params = normalizeParams(def, input);
  const horizonMin = Math.round(Number(params['horizonMin']) / BUCKET_MIN) * BUCKET_MIN;

  const baselineEngine = live.clone(false);
  baselineEngine.clearScenario();
  const scenarioEngine = baselineEngine.clone(false);
  scenarioEngine.applyScenario(def.id, def.name, params);

  return {
    id: `RUN-${def.id}-${live.state.tick}-${Object.values(params).join('-')}`,
    scenarioId: def.id,
    params,
    horizonMin,
    startMinute: live.state.t,
    baseline: runSide(baselineEngine, horizonMin),
    scenario: runSide(scenarioEngine, horizonMin),
  };
}

function runSide(engine: SimulationEngine, horizonMin: number): ScenarioResultSide {
  const s = engine.state;
  const start: Record<string, Counters> = {};
  for (const m of MACHINES) start[m.id] = { ...engine.machine(m.id).tot };
  const shipped0 = s.shippedTotal;
  const alarms0 = s.alarmsRaised;
  const packedNow = () =>
    MACHINES.filter((m) => m.stageId === 'pck-label').reduce((q, m) => q + engine.machine(m.id).tot.good, 0);

  const series: { t: number; packed: number }[] = [];
  const packed0 = packedNow();
  let last = packed0;
  for (let min = SERIES_STEP; min <= horizonMin; min += SERIES_STEP) {
    engine.runFor(SERIES_STEP);
    const now = packedNow();
    series.push({ t: min, packed: (now - last) / SERIES_STEP });
    last = now;
  }
  engine.drainEvents();

  const delta = (id: string, key: keyof Counters) => engine.machine(id).tot[key] - start[id]![key];
  const oee = aggregateOee(
    MACHINES.filter((m) => m.stageId !== 'wh').map((m) => ({
      plannedMin: delta(m.id, 'planned'),
      operatingMin: delta(m.id, 'operating'),
      idealCycleMin: 1 / m.idealRate,
      totalCount: delta(m.id, 'total'),
      goodCount: delta(m.id, 'good'),
    })),
  );
  const total = (key: keyof Counters) => MACHINES.reduce((n, m) => n + delta(m.id, key), 0);
  return {
    packed: last - packed0,
    shipped: s.shippedTotal - shipped0,
    backlog: engine.backlog(),
    oee: oee.oee,
    availability: oee.availability,
    quality: oee.quality,
    downtimeMin: total('downtime'),
    energyKwh: total('energy'),
    alarms: s.alarmsRaised - alarms0,
    departments: Object.fromEntries(
      DEPARTMENTS.filter((d) => d.outputStage).map((d) => [
        d.id,
        MACHINES.filter((m) => m.departmentId === d.id && m.stageId === d.outputStage).reduce(
          (q, m) => q + delta(m.id, 'good'),
          0,
        ),
      ]),
    ),
    series,
  };
}

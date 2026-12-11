/**
 * OEE maths. Time is in minutes, counts are in machine output units, cycle time is minutes/unit.
 *
 *   Availability = Operating Time / Planned Production Time
 *   Performance  = Ideal Cycle Time x Total Count / Operating Time
 *   Quality      = Good Count / Total Count
 *   OEE          = Availability x Performance x Quality
 *
 * Aggregation: departments make different units (metres, pieces, kilograms), so counts are never summed
 * directly. Each machine's counts are first converted to "ideal minutes" (count x ideal cycle time), which
 * is unit-free, and the three factors are computed on the summed minutes. The product then collapses to
 *   OEE = sum(ideal minutes of good output) / sum(planned minutes)
 * i.e. a planned-time-weighted average of machine OEE.
 */
export interface OeeInput {
  plannedMin: number;
  operatingMin: number;
  idealCycleMin: number;
  totalCount: number;
  goodCount: number;
}

export interface OeeResult {
  availability: number;
  performance: number;
  quality: number;
  oee: number;
}

export function safeDiv(a: number, b: number): number {
  return b > 1e-9 && Number.isFinite(a) ? a / b : 0;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function aggregateOee(inputs: readonly OeeInput[]): OeeResult {
  let planned = 0;
  let operating = 0;
  let idealTotal = 0;
  let idealGood = 0;
  for (const i of inputs) {
    planned += i.plannedMin;
    operating += i.operatingMin;
    idealTotal += i.idealCycleMin * i.totalCount;
    idealGood += i.idealCycleMin * i.goodCount;
  }
  const availability = clamp01(safeDiv(operating, planned));
  const performance = clamp01(safeDiv(idealTotal, operating));
  const quality = clamp01(safeDiv(idealGood, idealTotal));
  return { availability, performance, quality, oee: availability * performance * quality };
}

export function computeOee(input: OeeInput): OeeResult {
  return aggregateOee([input]);
}

import { describe, expect, it } from 'vitest';
import {
  aggregateOee,
  BUFFERS,
  computeOee,
  DEFAULT_ROUTES,
  DEPARTMENTS,
  MACHINES,
  normalizeParams,
  processNodeById,
  PROFILES,
  SCENARIOS,
  STAGES,
  validateLayout,
  WAREHOUSES,
} from '../src/index';

describe('OEE', () => {
  it('matches the textbook definition', () => {
    const r = computeOee({
      plannedMin: 480,
      operatingMin: 400,
      idealCycleMin: 0.5,
      totalCount: 700,
      goodCount: 665,
    });
    expect(r.availability).toBeCloseTo(400 / 480);
    expect(r.performance).toBeCloseTo(350 / 400);
    expect(r.quality).toBeCloseTo(0.95);
    expect(r.oee).toBeCloseTo((400 / 480) * (350 / 400) * 0.95);
  });

  it('returns zero, never NaN, for zero denominators', () => {
    expect(
      computeOee({ plannedMin: 0, operatingMin: 0, idealCycleMin: 0, totalCount: 0, goodCount: 0 }),
    ).toEqual({ availability: 0, performance: 0, quality: 0, oee: 0 });
    expect(aggregateOee([]).oee).toBe(0);
  });
});

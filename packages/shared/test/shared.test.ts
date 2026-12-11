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

  it('aggregates machines with different units by planned time', () => {
    const a = { plannedMin: 60, operatingMin: 60, idealCycleMin: 0.01, totalCount: 6000, goodCount: 6000 }; // OEE 1
    const b = { plannedMin: 60, operatingMin: 30, idealCycleMin: 10, totalCount: 3, goodCount: 3 }; // OEE 0.5
    expect(aggregateOee([a, b]).oee).toBeCloseTo(0.75);
  });
});

describe('plant model', () => {
  it('has unique machine ids with valid references', () => {
    expect(new Set(MACHINES.map((m) => m.id)).size).toBe(MACHINES.length);
    for (const m of MACHINES) {
      expect(DEPARTMENTS.some((d) => d.id === m.departmentId)).toBe(true);
      expect(PROFILES[m.type]).toBeDefined();
      expect(m.stageId === 'wh' || STAGES.some((s) => s.id === m.stageId)).toBe(true);
    }
  });

  it('has a connected material graph', () => {
    const ids = new Set(BUFFERS.map((b) => b.id));
    expect(ids.size).toBe(BUFFERS.length);
    const produced = new Set(STAGES.flatMap((s) => s.recipes.map((r) => r.output)));
    for (const w of WAREHOUSES) {
      for (const i of w.items) {
        if (i.sink.kind === 'buffer') produced.add(i.sink.buffer);
        if (i.source.kind === 'buffer') expect(ids.has(i.source.buffer)).toBe(true);
      }
    }
    for (const s of STAGES) {
      expect(
        MACHINES.some((m) => m.stageId === s.id),
        `${s.id} has no machine`,
      ).toBe(true);
      for (const r of s.recipes) {
        expect(ids.has(r.output)).toBe(true);
        for (const i of r.inputs) expect(produced.has(i.buffer), `${i.buffer} has no producer`).toBe(true);
      }
    }
  });

  it('keeps every route step valid, with a distinct chain stream per product', () => {
    for (const r of DEFAULT_ROUTES) {
      for (const s of [...r.streams.flatMap((x) => x.steps), ...r.tail])
        expect(processNodeById.has(s)).toBe(true);
    }
    expect(new Set(DEFAULT_ROUTES.map((r) => r.streams[1]!.steps.join())).size).toBe(3);
  });
});

describe('layout validation', () => {
  const base = MACHINES.map((m) => ({ machineId: m.id, x: m.x, z: m.z, rotation: m.rotation }));
  const move = (id: string, x: number, z: number) =>
    validateLayout(base.map((p) => (p.machineId === id ? { ...p, x, z } : p)));

  it('accepts the default layout', () => expect(validateLayout(base)).toEqual([]));

  it('rejects out-of-bounds, overlapping and restricted placements', () => {
    expect(move('WVG-01', 60, 0).some((i) => i.kind === 'BOUNDARY')).toBe(true);
    const overlaps = move('WVG-01', -2.5, -12).filter((i) => i.kind === 'OVERLAP');
    expect(overlaps.map((i) => i.machineId).sort()).toEqual(['WVG-01', 'WVG-02']);
    expect(move('WVG-01', -20, 15).some((i) => i.kind === 'RESTRICTED')).toBe(true);
  });

  it('ignores machines on other floors', () => {
    expect(move('WVG-01', -9.5, -12).filter((i) => i.message.includes('Dyeing'))).toEqual([]);
  });
});

describe('scenario parameters', () => {
  it('fills defaults and clamps', () => {
    const def = SCENARIOS.find((s) => s.id === 'weaving-failure')!;
    expect(normalizeParams(def, { count: 99, durationMin: 'x' })).toEqual({
      count: 6,
      durationMin: 180,
      horizonMin: 480,
    });
  });
});

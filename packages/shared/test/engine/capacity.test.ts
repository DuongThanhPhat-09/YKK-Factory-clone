import { beforeAll, describe, expect, it } from 'vitest';
import { bufferById, BUFFERS, WAREHOUSES } from '../../src/index';
import type { SimulationEngine } from '../../src/engine/engine';
import { createSettledEngine } from './warm';

let warm: SimulationEngine;
beforeAll(() => {
  warm = createSettledEngine();
});
const fresh = () => warm.clone();

describe('material flow', () => {
  it('keeps buffers within capacity and never negative', () => {
    const e = fresh();
    for (let i = 0; i < 2000; i++) {
      e.step();
      for (const b of BUFFERS) {
        const v = e.state.buffers[b.id]!;
        expect(v).toBeGreaterThanOrEqual(-1e-6);
        expect(v).toBeLessThanOrEqual(bufferById.get(b.id)!.capacity + 1e-6);
      }
    }
  });
  it('never stores more than the warehouse holds', () => {
    const e = fresh();
    // Checked every hour of a day. A store may run empty for a while when what comes after it takes all there is.
    const most = new Map<string, number>();
    for (let hour = 0; hour < 24; hour++) {
      e.runFor(60);
      for (const w of WAREHOUSES) {
        const used = e.state.warehouses[w.id]!.slots.filter(Boolean).length;
        expect(used).toBeLessThanOrEqual(w.bays * w.levels * 2);
        most.set(w.id, Math.max(most.get(w.id) ?? 0, used));
      }
    }
    for (const w of WAREHOUSES) expect(most.get(w.id)).toBeGreaterThan(0);
  });
  it('stays productive over two simulated days', () => {
    const e = fresh();
    e.runFor(2880);
    const k = e.live({ running: true, speed: 1 }, 1).kpis.site;
    expect(k.achievement).toBeGreaterThan(0.6);
    expect(k.oee).toBeGreaterThan(0.6);
    // Two days of traffic planned vehicle by vehicle take a while, more so next to the other test files.
  }, 180_000);
});

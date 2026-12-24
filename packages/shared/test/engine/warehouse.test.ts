import {
  bufferById,
  containersFor,
  containersStored,
  itemMaterial,
  palletLimit,
  slotCount,
  WAREHOUSES,
} from '@twin/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { SimulationEngine } from '@twin/shared/engine/engine';
import { flowLive } from '@twin/shared/engine/flow-view';

const stores = (e: SimulationEngine) => e.live({ running: true, speed: 1 }, 1).warehouses;
const noteOf = (e: SimulationEngine, id: string) =>
  flowLive(e).balance.find((b) => b.departmentId === id)!.stockNote;

describe('stock over a day', () => {
  const HOURS = [0, 1, 4, 12, 24];
  let e: SimulationEngine;
  const seen: {
    hour: number;
    stores: ReturnType<typeof stores>;
    moved: Record<string, number>;
    note: string;
  }[] = [];

  beforeAll(() => {
    e = SimulationEngine.create(20260105);
    const moved: Record<string, number> = {};
    let at = 0;
    for (const hour of HOURS) {
      for (; at < hour; at++) {
        e.runFor(60);
        for (const m of e.drainEvents().movements) {
          const key = `${m.itemId}:${m.direction}`;
          moved[key] = (moved[key] ?? 0) + 1;
        }
        for (const [b, level] of Object.entries(e.state.buffers)) {
          if (level < -1e-6 || level > bufferById.get(b)!.capacity + 1e-6)
            throw new Error(`${b} holds ${level} after ${at + 1} h`);
        }
      }
      seen.push({ hour, stores: stores(e), moved: { ...moved }, note: noteOf(e, 'WH2') ?? '' });
    }
  }, 120_000);

  it.each(HOURS.map((h, i) => [h, i] as const))('after %i h the places agree with the stock', (_, i) => {
    for (const s of seen[i]!.stores) {
      const w = WAREHOUSES.find((x) => x.id === s.id)!;
      const taken = s.slots.filter((v) => v >= 0);
      expect(s.slots).toHaveLength(slotCount(w));
      expect(s.occupied).toBe(taken.length);
      expect(s.occupied).toBeLessThanOrEqual(palletLimit(w));
      let containers = 0;
      w.items.forEach((item, k) => {
        const { pallets, quantity } = s.items[k]!;
        expect(taken.filter((v) => v === k)).toHaveLength(pallets);
        expect(pallets).toBeLessThanOrEqual(item.maxPallets);
        expect(quantity).toBeCloseTo(pallets * item.palletQty, 6);
        containers += pallets * containersFor(itemMaterial(item), item.palletQty);
      });
      // What the 3D view shows for these places is this stock: no more and no less.
      expect(containersStored(w, s.slots)).toBe(containers);
    }
  });

  it('holds what it began with, and what came in less what went out', () => {
    for (const { stores: list, moved } of seen)
      for (const s of list) {
        const w = WAREHOUSES.find((x) => x.id === s.id)!;
        w.items.forEach((item, k) => {
          const lifted =
            s.crane.busy && s.crane.direction === 'OUTBOUND' && s.crane.itemId === item.id ? 1 : 0;
          const want =
            item.initialPallets + (moved[`${item.id}:INBOUND`] ?? 0) - (moved[`${item.id}:OUTBOUND`] ?? 0);
          expect(s.items[k]!.pallets + lifted, item.id).toBe(want);
        });
      }
  });

  it('keeps every pallet once', () => {
    const all = Object.values(e.state.warehouses).flatMap((w) => [
      ...w.slots.flatMap((x) => (x ? [x.batch] : [])),
      ...(w.current ? [w.current.batch] : []),
    ]);
    expect(new Set(all).size).toBe(all.length);
  });

  it('says why the chain store runs empty: its tape and chain go to the lines at once', () => {
    const { stores: list, note } = seen.at(-1)!;
    const s = list.find((x) => x.id === 'WH2')!;
    expect(s.items.some((i) => i.pallets === 0)).toBe(true);
    expect(note).toMatch(/^(None (of these )?in stock|None of these held|No stock held).*made .*used/);
  });
});

describe('finished goods against orders', () => {
  const start = () => {
    const e = SimulationEngine.create(7);
    e.runFor(60);
    e.drainEvents();
    return e;
  };

  it('are handed out at once while orders wait, and the store says so', () => {
    const e = start();
    expect(noteOf(e, 'WH3')).toBeNull();
    for (const p of Object.keys(e.state.owed)) e.state.owed[p] = 200_000;
    e.runFor(240);
    const s = stores(e).find((x) => x.id === 'WH3')!;
    expect(s.occupied).toBeLessThanOrEqual(2);
    expect(noteOf(e, 'WH3')).toMatch(/^No stock held: [\d,]+ zippers on order/);
  });

  it('names the goods that are missing while others are still in store', () => {
    const e = start();
    e.state.owed['plastic'] = 200_000;
    e.runFor(240);
    const s = stores(e).find((x) => x.id === 'WH3')!;
    expect(s.occupied).toBeGreaterThan(2);
    expect(noteOf(e, 'WH3')).toMatch(/^No [^:]*Plastic[^:]* held: /);
    expect(noteOf(e, 'WH3')).not.toMatch(/Metal|Coil/);
  });

  it('are stored again once no order waits', () => {
    const e = start();
    for (const p of Object.keys(e.state.owed)) e.state.owed[p] = 200_000;
    e.runFor(240);
    for (const p of Object.keys(e.state.owed)) e.state.owed[p] = -20_000;
    e.runFor(60);
    expect(stores(e).find((x) => x.id === 'WH3')!.occupied).toBeGreaterThan(8);
    expect(noteOf(e, 'WH3')).toBeNull();
  });

  it('explaining the stock changes nothing', () => {
    const e = start();
    const before = JSON.stringify(e.state);
    noteOf(e, 'WH3');
    expect(JSON.stringify(e.state)).toBe(before);
  });
});

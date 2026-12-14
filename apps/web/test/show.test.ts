import {
  BAY_PALLETS,
  containersFor,
  DEFAULT_ROUTES,
  type FlowLive,
  MACHINES,
  processNodeById,
  type ServerMessage,
} from '@twin/shared';
import { CALM_TICK_MIN } from '@twin/shared/engine/state';
import { describe, expect, it } from 'vitest';
import { Playback } from '../src/scene/flow/playback';
import { onBoard } from '../src/scene/flow/vehicles';
import { standing, truckedIn, truckPallets } from '../src/scene/flow/where';
import { WHAT } from '../src/show/words';
import { LOOP_MS, Runner } from '../src/sim/runner';

const collect = () => {
  const sent: ServerMessage[] = [];
  const runner = new Runner((m) => sent.push(m));
  return { runner, sent, last: () => sent.at(-1)!.data };
};

describe('the simulation in the browser', () => {
  it('starts in full swing: goods in all stores, machines at work, vehicles on their way', () => {
    const { runner } = collect();
    const s = runner.state();
    for (const w of s.warehouses) expect(w.occupied / w.total).toBeGreaterThan(0.45);
    const busy = MACHINES.filter((m) => s.flow.machines[m.id]?.job);
    expect(busy.length).toBeGreaterThan(MACHINES.length * 0.85);
    expect(s.flow.transports.length).toBeGreaterThan(5);
  });

  it('runs on one clock: pause, resume, speed', () => {
    const { runner, sent, last } = collect();
    runner.tick();
    const t = last().t;
    runner.tick();
    expect(last().t - t).toBeCloseTo(CALM_TICK_MIN, 9);

    runner.order({ action: 'pause' });
    expect(last().running).toBe(false);
    const still = JSON.stringify(last().flow.vehicles);
    const n = sent.length;
    for (let i = 0; i < 5; i++) runner.tick();
    expect(sent).toHaveLength(n);
    expect(JSON.stringify(runner.state().flow.vehicles)).toBe(still);

    runner.order({ action: 'resume' });
    runner.order({ action: 'speed', speed: 5 });
    const before = last().t;
    runner.tick();
    expect(last().t - before).toBeCloseTo(5 * CALM_TICK_MIN, 9);
    // Only the speeds there are.
    runner.order({ action: 'speed', speed: 1000 });
    expect(last().speed).toBe(5);
  });

  it('each message goes on from where the one before it ended, so that the picture can move without a jump', () => {
    const { runner, last } = collect();
    runner.publish('snapshot');
    let end = last().flow.window.to;
    for (let i = 0; i < 60; i++) {
      if (i === 20) runner.order({ action: 'speed', speed: 5 });
      if (i === 40) {
        runner.order({ action: 'pause' });
        runner.order({ action: 'resume' });
      }
      runner.tick();
      expect(last().flow.window.from).toBeCloseTo(end, 6);
      expect(last().flow.window.to).toBeGreaterThan(end);
      end = last().flow.window.to;
    }
  });

  it('rests while nobody looks, and goes on from there', () => {
    const { runner, sent, last } = collect();
    runner.tick();
    const t = last().t;
    runner.order({ action: 'sleep' });
    for (let i = 0; i < 20; i++) runner.tick();
    expect(sent).toHaveLength(1);
    runner.order({ action: 'wake' });
    runner.tick();
    expect(last().t - t).toBeCloseTo(CALM_TICK_MIN, 9);
  });

  it('starts again from the same factory', () => {
    const { runner, sent, last } = collect();
    const first = JSON.stringify(runner.state().warehouses);
    for (let i = 0; i < 40; i++) runner.tick();
    expect(JSON.stringify(last().warehouses)).not.toBe(first);
    runner.order({ action: 'pause' });
    runner.order({ action: 'reset' });
    expect(sent.at(-1)!.type).toBe('snapshot');
    expect(last().running).toBe(true);
    expect(JSON.stringify(last().warehouses)).toBe(first);
  });
});

describe('pallets between the docks and the trucks, as drawn', () => {
  it('are never drawn twice and never jump', () => {
    const { runner, last } = collect();
    const p = new Playback();
    /** Where each pallet was drawn last: on the dock or with a truck. */
    let was = new Map<string, [number, number, number]>();
    let handled = 0;
    let worst = 0;
    const problems: string[] = [];
    const qty = new Map<string, number>();
    const FRAMES = 6;
    const dt = LOOP_MS / 1000 / FRAMES;
    let now = 0;
    for (let step = 0; step < 4 * 260; step++) {
      runner.tick();
      const { flow } = last();
      for (const b of flow.batches) qty.set(b.id, containersFor(b.material, b.quantity));
      p.receive(flow, now);
      for (let f = 0; f < FRAMES; f++) {
        now += dt;
        p.tick(now, dt, true);
        const shown: FlowLive = p.shown!;
        const drawn = new Map<string, { n: number; at: [number, number, number] }>();
        const add = (id: string, n: number, at: [number, number, number]) => {
          const d = drawn.get(id);
          if (d) d.n += n;
          else drawn.set(id, { n, at });
        };
        const outside = new Set<string>();
        const { goods } = standing(shown, {}, () => true, p.handled(), truckedIn(p.playing));
        for (const g of goods)
          if (g.floorId === null) {
            outside.add(g.batchId);
            add(g.batchId, g.spots.length, g.spots[0]!);
          }
        for (const { pallet, at } of truckPallets(shown, p.trucks())) {
          outside.add(pallet.batchId);
          add(pallet.batchId, pallet.containers, [at.x, at.y, at.z]);
          handled++;
        }
        for (const v of p.vehicles.values())
          for (const l of v.loads) {
            if (!outside.has(l.batchId)) continue;
            const on = Array.from({ length: l.unloading ? l.before : l.containers }, (_, i) => i);
            add(l.batchId, on.filter((i) => onBoard(i, l.aboard) > 0 || !l.unloading).length, [0, 0, 0]);
          }
        for (const [id, d] of drawn)
          if (d.n > (qty.get(id) ?? 0)) problems.push(`${id}: ${d.n} of ${qty.get(id)} at step ${step}.${f}`);

        const place = new Map<string, [number, number, number]>();
        for (const { pallet, at } of truckPallets(shown, p.trucks()))
          place.set(pallet.batchId, [at.x, at.y, at.z]);
        for (const [id, at] of place) {
          const before = was.get(id);
          if (before) worst = Math.max(worst, Math.hypot(...at.map((v, i) => v - before[i]!)));
        }
        was = place;
      }
    }
    expect(problems.slice(0, 5)).toEqual([]);
    expect(handled).toBeGreaterThan(BAY_PALLETS * FRAMES * 20);
    // At this speed a pallet is moved in two seconds, so a twelfth of a second is a short way.
    expect(worst).toBeLessThan(0.75);
  }, 120_000);
});

describe('what the pages say', () => {
  it('every machine and every step of a product has a sentence', () => {
    for (const m of MACHINES) expect(WHAT[m.stageId], m.id).toBeTruthy();
    for (const r of DEFAULT_ROUTES)
      for (const id of [...r.streams.flatMap((s) => s.steps), ...r.tail]) {
        const n = processNodeById.get(id)!;
        if (n.stageId) expect(WHAT[n.stageId], id).toBeTruthy();
      }
  });
});

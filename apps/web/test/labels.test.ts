import type { DoorLive, FlowLive } from '@twin/shared';
import { describe, expect, it } from 'vitest';
import { type Candidate, LABEL_GAP, PANEL_MARGIN, placeLabels } from '../src/scene/Label';
import { Playback } from '../src/scene/flow/playback';

describe('labels', () => {
  const label = (id: string, x: number, y: number, z = 0, depth = 10): Candidate => ({
    id,
    x,
    y,
    w: 80,
    h: 20,
    z,
    depth,
  });

  it('never cover a panel, even partly, nor come closer to it than a margin', () => {
    const panel = { x0: 400, y0: 0, x1: 700, y1: 600 };
    const shown = placeLabels(
      [
        label('in', 500, 100),
        label('edge', 400 - 40 - PANEL_MARGIN + 1, 100),
        label('clear', 400 - 40 - PANEL_MARGIN - 1, 300),
      ],
      [panel],
    );
    expect([...shown]).toEqual(['clear']);
  });

  it('never overlap: the more important one stays, then the nearer one', () => {
    const shown = placeLabels(
      [
        label('far', 100, 100, 0, 50),
        label('near', 120, 105, 0, 5),
        label('fault', 140, 110, 2, 80),
        label('alone', 600, 400),
      ],
      [],
    );
    expect([...shown].sort()).toEqual(['alone', 'fault']);
    const again = placeLabels([label('far', 100, 100, 0, 50), label('near', 120, 105, 0, 5)], []);
    expect([...again]).toEqual(['near']);
  });

  it('keep a small gap between those that show, and decide the same way every time', () => {
    const a = label('a', 100, 100);
    const touching = label('b', 100 + 80 + LABEL_GAP - 1, 100);
    const apart = label('c', 100, 100 + 20 + LABEL_GAP + 1);
    expect([...placeLabels([a, touching, apart], [])].sort()).toEqual(['a', 'c']);
    const list = Array.from({ length: 40 }, (_, i) =>
      label(`m${i}`, (i * 37) % 700, (i * 53) % 400, i % 3, i),
    );
    expect([...placeLabels(list, [])]).toEqual([...placeLabels([...list].reverse(), [])]);
  });
});

describe('doors as shown', () => {
  const door = (state: DoorLive['state'], motion: number[], open: number): DoorLive => ({
    id: 'F2-E',
    state,
    open,
    vehicleId: null,
    queue: 0,
    motion,
    passes: 0,
    fault: null,
    release: [],
    sensors: { approach: [], threshold: [], exit: [] },
    zones: [],
    standing: null,
  });
  const message = (from: number, to: number, doors: DoorLive[]) =>
    ({
      vehicles: [],
      samples: 8,
      window: { from, to },
      doors,
      batches: [],
      machines: {},
      transports: [],
    }) as unknown as FlowLive;

  it('open and close as the server says, at the time shown, and say so', () => {
    const pb = new Playback();
    pb.receive(message(0, 0.25, [door('CLOSED', [], 0)]), 0);
    pb.receive(message(0.25, 0.5, [door('OPEN', [0.25, 0, 0.35, 1, 0.5, 1], 1)]), 0);
    pb.receive(message(0.5, 0.75, [door('CLOSED', [0.5, 1, 0.6, 1, 0.7, 0, 0.75, 0], 0)]), 0);
    const seen: string[] = [];
    for (let k = 0; k < 120; k++) {
      pb.tick(0, 0.0125, true);
      const s = pb.doorState(0)!;
      if (seen.at(-1) !== s) seen.push(s);
      expect(pb.doorOpen(0)).toBeGreaterThanOrEqual(0);
      expect(pb.doorOpen(0)).toBeLessThanOrEqual(1);
    }
    expect(seen).toEqual(['OPENING', 'OPEN', 'CLOSING', 'CLOSED']);
  });

  it('hold still while the simulation is paused, and show a fault as a fault', () => {
    const pb = new Playback();
    pb.receive(message(0, 0.25, [door('CLOSED', [], 0)]), 0);
    pb.receive(message(0.25, 0.5, [door('FAULT', [0.25, 0.4, 0.5, 0.4], 0.4)]), 0);
    pb.tick(0, 0.1, true);
    const open = pb.doorOpen(0);
    for (let k = 0; k < 20; k++) pb.tick(0, 0.1, false);
    expect(pb.doorOpen(0)).toBe(open);
    expect(pb.doorState(0)).toBe('FAULT');
  });
});

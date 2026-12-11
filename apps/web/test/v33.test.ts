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
});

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
});

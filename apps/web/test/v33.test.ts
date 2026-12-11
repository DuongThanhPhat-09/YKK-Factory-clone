import type { DoorLive, FlowLive } from '@twin/shared';
import { describe, expect, it } from 'vitest';
import { type Candidate, LABEL_GAP, PANEL_MARGIN, placeLabels } from '../src/scene/Label';
import { Playback } from '../src/scene/flow/playback';

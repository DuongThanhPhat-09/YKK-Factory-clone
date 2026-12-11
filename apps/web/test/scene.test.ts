import {
  footprintRect,
  DEFAULT_ROUTES,
  MACHINE_STATUSES,
  MACHINES,
  type MachineStatus,
  PROFILES,
  slotCount,
  WAREHOUSES,
} from '@twin/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { machineView, viewFor, type ViewState } from '../src/scene/camera/views';
import { buildNetwork, hopsOnLane, LANE, LANES, pointAlong } from '../src/scene/effects/network';
import { buildLinks, floorPath } from '../src/scene/effects/routes';
import { setupFor } from '../src/scene/environment/presets';
import type { Lod, Part } from '../src/scene/kit';
import { advanceDrive, type Drive, driveOf, PACE } from '../src/scene/machines/drive';
import { machineModel, type ModelType, variantOf } from '../src/scene/machines/index';
import { slotPosition } from '../src/scene/warehouse/slots';
import { useLive } from '../src/store/live';
import { useUi } from '../src/store/ui';

// The stores remember settings in the browser.
vi.hoisted(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => kept.set(k, v),
  });
});

const modelled = MACHINES.filter((m) => m.type !== 'asrs');
const models = [...new Map(modelled.map((m) => [`${m.type}:${variantOf(m)}`, m])).values()];
const triangles = (parts: Part[]) =>
  parts.reduce((n, p) => {
    const g = p.geometry;
    return n + (g.index ? g.index.count : g.attributes['position']!.count) / 3;
  }, 0);

describe('machine models', () => {
  it('gives every machine a model with something that moves', () => {
    for (const m of modelled) {
      const model = machineModel(m.type as ModelType, variantOf(m), 1);
      expect(model.fixed.length, m.id).toBeGreaterThan(0);
      expect(model.moving.length + model.flows.length, m.id).toBeGreaterThan(0);
    }
  });
});

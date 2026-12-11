import {
  type BatchDto,
  checkPath,
  CONTAINER,
  DECK_Y,
  type FlowLive,
  PER_CONTAINER,
  standCount,
  type TraceNode,
  transportPath,
  VEHICLE_TYPE_IDS,
  type VehicleLive,
  VEHICLES,
  type Knot,
  type MotionPiece,
  motionBody,
  type Point3,
  vehicleAt,
} from '@twin/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { traceColumns } from '../src/components/TraceGraph';
import { viewFor } from '../src/scene/camera/views';
import { GOODS_KINDS, goodsModel, tintOf } from '../src/scene/flow/goods';
import {
  CATEGORY,
  categoryColor,
  inTheOpen,
  matches,
  NO_FILTER,
  onFloor,
  pathOf,
  STAND_CAPACITY,
  standing as place,
} from '../src/scene/flow/where';
import { shaftParts } from '../src/scene/building/Logistics';
import { FASTEST, MESSAGE_S, Playback } from '../src/scene/flow/playback';
import { onBoard, vehicleModel } from '../src/scene/flow/vehicles';
import { useUi } from '../src/store/ui';

vi.hoisted(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => kept.set(k, v),
  });
});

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

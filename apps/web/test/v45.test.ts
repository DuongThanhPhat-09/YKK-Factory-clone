// @vitest-environment jsdom
import { MACHINES, type MachineStatus } from '@twin/shared';
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type Arm,
  buildingColliders,
  type Collider,
  floorColliders,
  follow,
  MARGIN,
  span,
} from '../src/scene/camera/collision';

import {
  buildingById,
  clearanceFor,
  doorClearance,
  DOOR_FAULT_IDS,
  DOOR_FAULTS,
  DOOR_HEIGHT,
  DOOR_HOLE_HALF,
  DOOR_JAMB,
  DOOR_LEAF_PLANE,
  DOOR_ROTATION,
  DOOR_WIDTH,
  doorToScene,
  doorTravel,
  DOORS,
  DOORWAY_R,
  FLOOR_Y,
  OUTWARD,
  SLIDE_LEAF,
  VEHICLE_TYPE_IDS,
  clears,
} from '@twin/shared';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  drumAt,
  drumReach,
  FACE,
  rollingHousing,
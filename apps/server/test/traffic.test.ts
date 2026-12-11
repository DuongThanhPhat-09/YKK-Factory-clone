import {
  fleetById,
  HANDLING_MIN,
  LIFT_MIN,
  machineById,
  type Point3,
  stopPlace,
  toWorld,
  VEHICLES,
  sampleTimes,
  vehicleAt,
} from '@twin/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/engine/engine';
import { AGE_M, URGENT_M } from '../src/engine/fleet';
import { flowLive } from '../src/engine/flow-view';
import {
  type EngineState,
  type StepRt,
  TICK_MIN,
  type TransportRt,
  type VehicleRt,
} from '../src/engine/state';
import { EVER, type Pose, schedule, type Slot, Timetable, touches } from '../src/engine/traffic';

// ------------------------------------------------------------------ the rules, on their own

const R = 0.5;
const STEP_MIN = 0.1;

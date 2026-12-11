import {
  cargoAt,
  DOOR_WIDTH,
  type DoorDef,
  DOORS,
  type FlowLive,
  sampleTimes,
  vehicleAt,
  VEHICLES,
  type VehicleType,
} from '@twin/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/engine/engine';
import { flowLive } from '../src/engine/flow-view';
import { TICK_MIN } from '../src/engine/state';

let warm: SimulationEngine;
beforeAll(() => {
  warm = SimulationEngine.create(7);
  warm.runFor(90);
  warm.drainEvents();
});
const fresh = () => warm.clone();
const doors = (e: SimulationEngine) => e.state.flow.doors!;

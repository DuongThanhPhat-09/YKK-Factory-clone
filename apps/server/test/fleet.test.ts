import {
  capacityOf,
  checkPoint,
  fleetById,
  FLEET,
  floorHeightOf,
  LIFT_HALF,
  liftOf,
  BUILDINGS,
  obstacleAt,
  placeAt,
  stopPlace,
  stopSpot,
  toWorld,
  VEHICLES,
  sampleTimes,
  vehicleAt,
} from '@twin/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/engine/engine';
import { SUBSTEPS } from '../src/engine/fleet';
import { flowLive } from '../src/engine/flow-view';
import { type EngineState, TICK_MIN, type VehicleRt } from '../src/engine/state';

let warm: SimulationEngine;
beforeAll(() => {
  warm = SimulationEngine.create(7);
  warm.runFor(90);
  warm.drainEvents();
});
const fresh = () => warm.clone();
const flow = (e: SimulationEngine) => e.state.flow;
const specOf = (v: VehicleRt) => VEHICLES[fleetById.get(v.id)!.type];
function until(e: SimulationEngine, done: () => boolean): void {
  for (let i = 0; !done(); i++) {
    if (i > 2880) throw new Error('It did not happen within half a simulated day');
    e.step();
  }
}

import { type MachinePlacement, MACHINES, PROFILES, type ServerMessage } from '@twin/shared';
import {
  clearSimulation,
  type Db,
  FLOW_RETAIN_MIN,
  loadSnapshot,
  persistEvents,
  pruneHistory,
  reconcile,
  saveSnapshot,
  seedStructure,
} from './db';
import { SimulationEngine } from './engine/engine';
import { DAY_MIN, type EngineState, newEvents } from './engine/state';

/** Real-time loop period. At 1x, one engine step (0.25 simulated minutes) runs per period. */
const LOOP_MS = 500;
const SNAPSHOT_EVERY = 20;
const PRUNE_EVERY = 600;
/** Simulated history generated on first start and on reset. */
export const HISTORY_MIN = DAY_MIN;
export const SPEEDS = [1, 2, 5] as const;

/** Adds demonstration maintenance tasks around the current time. */
function seedMaintenance(engine: SimulationEngine): void {
  const t = engine.state.t;
}

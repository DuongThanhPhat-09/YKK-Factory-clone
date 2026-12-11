import {
  aggregateOee,
  DEPARTMENTS,
  MACHINES,
  normalizeParams,
  scenarioById,
  type ScenarioResult,
  type ScenarioResultSide,
} from '@twin/shared';
import { SimulationEngine, SimulationError } from './engine';
import { BUCKET_MIN, type Counters } from './state';

const SERIES_STEP = 15;

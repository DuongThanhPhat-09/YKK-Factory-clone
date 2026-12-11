/** Conceptual transports between machines. They follow the fictional layout and are not real routes. */
import type { TransportMode } from './flow';
import {
  DOCK,
  type Place,
  type PlacementMap,
  planRoute,
  type Point2,
  type Point3,
  type Route,
  standSpot,
  stopSpot,
  YARD,
} from './nav';
import { machineById } from './plant';
import { driveMinutes, HANDLING_MIN, VEHICLES, type VehicleType } from './vehicles';

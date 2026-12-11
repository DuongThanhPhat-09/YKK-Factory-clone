import {
  buildingById,
  type BuildingId,
  FLOOR_Y,
  LANE_Z,
  liftOf,
  departmentById,
  MACHINES,
  processNodeById,
  type ProductId,
  type ProductRouteDto,
  STAGES,
  WAREHOUSES,
} from '@twin/shared';
import { floorY } from '../camera/views';
import { PRODUCT_IDS } from './routes';

export type Point = [number, number, number];

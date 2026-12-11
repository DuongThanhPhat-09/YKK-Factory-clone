import { DECK_Y, type VehicleType } from '@twin/shared';
import { Builder, type Part, range } from '../kit';

// ------------------------------------------------------------------ models

export interface WheelDef {
  x: number;
  z: number;
}
export interface VehicleModel {
  body: Part[];
  wheel: Part[];
  radius: number;
  wheels: WheelDef[];
}

const four = (x0: number, x1: number, z: number): WheelDef[] => [
  { x: x0, z },
  { x: x0, z: -z },
  { x: x1, z },
  { x: x1, z: -z },
];

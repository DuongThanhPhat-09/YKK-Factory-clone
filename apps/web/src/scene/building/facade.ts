import { type BuildingDef, DOORS } from '@twin/shared';
import { Builder, type Part, range, type V3 } from '../kit';
import { truss } from './Shell';

export const ACCENT: Record<string, string> = { F1: '#2b6cb0', F2: '#1f8f88', F3: '#bd6a28' };
const PANEL = '#b9c2c9';
const STEEL = '#6b7681';
const LIT = ['#ffd9a0', '#ffe7c2', '#cfe4ff', '#3a3f45', '#ffcf8d'];

const DOCKS: Record<string, number[]> = {
  F1: [12, 17, 22],
  F2: [-16, -11, 16],
  F3: [-24, -18.5, -13, -7.5, -2],
};
const ENTRANCE: Record<string, number> = { F1: -14, F2: 2, F3: 16 };

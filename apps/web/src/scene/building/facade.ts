import { type BuildingDef, DOORS } from '@twin/shared';
import { Builder, type Part, range, type V3 } from '../kit';
import { truss } from './Shell';

export const ACCENT: Record<string, string> = { F1: '#2b6cb0', F2: '#1f8f88', F3: '#bd6a28' };
const PANEL = '#b9c2c9';
const STEEL = '#6b7681';

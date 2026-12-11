import { BUILDINGS, DEPARTMENTS, PROFILES, machineById } from './plant';
import type { MachinePlacement, Rect } from './types';

/** Keep-out areas per floor (stair cores, main aisles, dock). Conceptual. */
export const RESTRICTED_AREAS: Record<string, { name: string; rect: Rect }[]> = {
  'F1-1': [{ name: 'Forklift aisle', rect: { x0: -28, z0: 14, x1: 12, z1: 19 } }],
  'F2-1': [{ name: 'Stair core', rect: { x0: -24, z0: 13, x1: -18, z1: 19 } }],
  'F2-2': [{ name: 'Stair core', rect: { x0: -24, z0: 13, x1: -18, z1: 19 } }],
  'F3-1': [{ name: 'Shipping dock', rect: { x0: -30, z0: 12, x1: 18, z1: 20 } }],
  'F3-2': [{ name: 'Stair core', rect: { x0: -30, z0: 14.5, x1: -23, z1: 20 } }],
};

export interface LayoutIssue {
  machineId: string;
  kind: 'BOUNDARY' | 'OVERLAP' | 'RESTRICTED';
  message: string;
}

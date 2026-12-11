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

/** Axis-aligned footprint. Rotation is in degrees; the editor snaps it to 90-degree steps. */
export function footprintRect(p: MachinePlacement): Rect {
  const m = machineById.get(p.machineId);
  if (!m) throw new Error(`Unknown machine ${p.machineId}`);
  const [w, d] = PROFILES[m.type].footprint;
  const quarter = Math.abs(Math.round(p.rotation / 90)) % 2 === 1;
  const hw = (quarter ? d : w) / 2;
  const hd = (quarter ? w : d) / 2;
  return { x0: p.x - hw, z0: p.z - hd, x1: p.x + hw, z1: p.z + hd };
}

export const rectsOverlap = (a: Rect, b: Rect): boolean =>
  a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;

export function validateLayout(placements: readonly MachinePlacement[]): LayoutIssue[] {
  const issues: LayoutIssue[] = [];
  const items = placements.map((p) => {
    const m = machineById.get(p.machineId);
    if (!m) throw new Error(`Unknown machine ${p.machineId}`);
    return { m, rect: footprintRect(p) };
  });
  items.forEach(({ m, rect }, i) => {
    const b = BUILDINGS.find((x) => x.id === m.buildingId)!;
    const hw = b.width / 2 - 0.5;
    const hd = b.depth / 2 - 0.5;
    if (rect.x0 < -hw || rect.x1 > hw || rect.z0 < -hd || rect.z1 > hd) {
      issues.push({
        machineId: m.id,
        kind: 'BOUNDARY',
        message: `${m.name} is outside the ${b.name} floor boundary`,
      });
    }
    for (const area of RESTRICTED_AREAS[m.floorId] ?? []) {
      if (rectsOverlap(rect, area.rect)) {
        issues.push({
          machineId: m.id,
          kind: 'RESTRICTED',
          message: `${m.name} is inside a restricted area (${area.name})`,
        });
      }
    }
    for (let j = i + 1; j < items.length; j++) {
      const o = items[j]!;
      if (o.m.floorId === m.floorId && rectsOverlap(rect, o.rect)) {
        const message = `${m.name} overlaps ${o.m.name}`;
        issues.push(
          { machineId: m.id, kind: 'OVERLAP', message },
          { machineId: o.m.id, kind: 'OVERLAP', message },
        );
      }
    }
  });
  return issues;
}

export const departmentsOnFloor = (floorId: string) => DEPARTMENTS.filter((d) => d.floorId === floorId);

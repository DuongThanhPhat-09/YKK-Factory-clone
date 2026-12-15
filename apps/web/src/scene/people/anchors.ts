import {
  footprintRect,
  headingOf,
  MACHINES,
  type MachineType,
  obstaclesOn,
  type PlacementMap,
  WALKS,
} from '@twin/shared';

/** What somebody who looks after a machine has before them, in the space of the figure: ahead, height, to the right. */
export interface Anchor {
  /** Distance to the edge of the machine: hands stay on this side of it. */
  edge: number;
  x: number;
  y: number;
  z: number;
}

/** Height at which the part is that does the work, or one that shows how it is going. */
const HEIGHT: Partial<Record<MachineType, number>> = {
  asrs: 1.9,
  coilFormer: 1.2,
  dryer: 1.25,
  dyeing: 1.4,
  formingPress: 1.3,
  loom: 1.15,
  materialPrep: 1.45,
  molding: 1.3,
  yarnCreel: 1.5,
};
const USUAL = 1.2;

/** Nothing in reach: they look ahead. */
const FREE: Anchor = { edge: 9, x: 6, y: 1.3, z: 0 };
const known = new WeakMap<object, Map<string, Anchor>>();
const usual = {};

/** What there is to look at from a spot. */
export function anchorAt(floorId: string, spot: string, places?: PlacementMap): Anchor {
  let all = known.get(places ?? usual);
  if (!all) known.set(places ?? usual, (all = new Map<string, Anchor>()));
  const key = `${floorId}|${spot}`;
  let a = all.get(key);
  if (!a) all.set(key, (a = find(floorId, spot, places)));
  return a;
}

function find(floorId: string, spot: string, places?: PlacementMap): Anchor {
  const s = WALKS[floorId]?.spots[spot];
  const machines = MACHINES.filter((m) => m.floorId === floorId);
  if (!s || machines.length === 0) return FREE;
  const h = headingOf(s);
  const [c, n] = [Math.round(Math.cos(h)), Math.round(Math.sin(h))];
  const things = [
    ...machines.map((m) => ({
      rect: footprintRect(places?.[m.id] ?? { ...m, machineId: m.id }),
      height: HEIGHT[m.type] ?? USUAL,
    })),
    ...obstaclesOn(floorId, places)
      .filter((o) => o.name === 'Shelf' || o.name === 'Tank')
      .map((o) => ({ rect: o.rect, height: USUAL })),
  ];
  const inOrder = (p: number, q: number): [number, number] => (p < q ? [p, q] : [q, p]);
  let best = FREE;
  for (const { rect, height } of things) {
    // Two corners, as seen from here.
    const [ax, az, bx, bz] = [rect.x0 - s.at[0], rect.z0 - s.at[1], rect.x1 - s.at[0], rect.z1 - s.at[1]];
    const ahead = inOrder(ax * c + az * n, bx * c + bz * n);
    const beside = inOrder(-ax * n + az * c, -bx * n + bz * c);
    if (ahead[0] < -0.05 || ahead[0] > 2.4 || ahead[0] >= best.edge) continue;
    if (beside[0] > 0.1 || beside[1] < -0.1) continue;
    best = {
      edge: ahead[0],
      x: Math.min((ahead[0] + ahead[1]) / 2, ahead[0] + 1),
      y: height,
      z: Math.min(0.8, Math.max(-0.8, (beside[0] + beside[1]) / 2)),
    };
  }
  return best;
}

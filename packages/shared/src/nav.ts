/**
 * Where vehicles can drive. Floors are navigated in 2D around machines, stands, fixed equipment and walls; buildings
 * are left through doors and floors are changed in goods lifts. Everything here is conceptual: the layout is
 * fictional, and so are the routes.
 */
import { footprintRect } from './layout';
import { buildingById, BUILDINGS, machineById, MACHINES, PROFILES } from './plant';
import type { BuildingId, MachinePlacement, Rect } from './types';
import { BAY_PITCH, FLEET, VEHICLES } from './vehicles';

export type Point2 = [number, number];
export type Point3 = [number, number, number];
export type PlacementMap = Readonly<Record<string, MachinePlacement | undefined>>;

/** Free space a vehicle's centre keeps from anything solid. */
export const CLEARANCE = 0.65;
/** Distance between lanes in opposite directions: wide enough for any two vehicles to pass each other. */
export const LANE_PITCH = 1.2;
const LANE_HALF = LANE_PITCH / 2;
const CORNER = 0.9;
/** Distance from the walls: columns and cabinets stand along them. */
const WALL = 1.25;

/** Floor surface inside the buildings. Out of doors it is 0. */
export const FLOOR_Y = 0.25;
/** Not in a building, at ground level. Its coordinates are scene coordinates. */
export const YARD = 'YARD';

// ------------------------------------------------------------------ stands, where goods wait

/** Front to back and side to side size of a stand, and how far apart the stands are. */
export const STAND = { depth: 0.9, width: 1.12, pitch: 1.2 } as const;

export const placeOf = (id: string, places?: PlacementMap): MachinePlacement => {
  const m = machineById.get(id);
  if (!m) throw new Error(`Unknown machine ${id}`);
  return places?.[id] ?? { machineId: id, x: m.x, z: m.z, rotation: m.rotation };
};
const isStore = (id: string) => machineById.get(id)!.type === 'asrs';

/** Stands in front of a machine: one for output, the rest for input. */
export function standCount(id: string): number {
  if (isStore(id)) return 4;
  const w = PROFILES[machineById.get(id)!.type].footprint[0];
  return Math.min(6, Math.max(4, Math.floor((w + 1.4) / STAND.pitch)));
}

/** Middle of a stand, floor-local. 0 is for output, the next ones for input; -1 for rejects. */
export function standSpot(id: string, k: number, places?: PlacementMap): Point2 {
  const r = footprintRect(placeOf(id, places));
  if (!isStore(id)) return [r.x1 - 0.6 - k * STAND.pitch, r.z1 + 0.1 + STAND.depth / 2];
  // Beyond the roller beds at the end of the racks: in on the left, out on the right.
  const cx = (r.x0 + r.x1) / 2;
  const z = r.z1 + 0.95 + STAND.depth / 2;
  return k <= 0 ? [cx + 2.35 - k * STAND.pitch, z] : [cx - 2.9 + (k - 1) * STAND.pitch, z];
}

/** Where a vehicle stops to load (`out`) or unload (`in`), floor-local. */
export function stopSpot(id: string, side: 'in' | 'out', places?: PlacementMap): Point2 {
  const k = side === 'out' ? 0 : Math.min(2, standCount(id) - 1);
  const [x, z] = standSpot(id, k, places);
  return [x, z + STAND.depth / 2 + CLEARANCE + 0.05];
}

/** Floor area taken by the stands of a machine. */
export function standsRect(id: string, places?: PlacementMap): Rect {
  const xs = Array.from({ length: standCount(id) }, (_, k) => standSpot(id, k, places)[0]);
  const z = standSpot(id, 0, places)[1];
  return {
    x0: Math.min(...xs) - STAND.width / 2,
    x1: Math.max(...xs) + STAND.width / 2,
    z0: z - STAND.depth / 2,
    z1: z + STAND.depth / 2,
  };
}

// ------------------------------------------------------------------ lifts, doors, ramps

export interface LiftDef {
  buildingId: BuildingId;
  /** Middle of the platform, floor-local. */
  x: number;
  z: number;
  /** Where a vehicle waits its turn, beside the way out. */
  queue: Point2;
  /** Where a vehicle comes out. */
  gate: Point2;
}
/** Half the size of a lift platform. */
export const LIFT_HALF = 1.4;
export const LIFTS: LiftDef[] = [
  { buildingId: 'F2', x: -21.6, z: 3.7, queue: [-16.5, 4.5], gate: [-19, 3.7] },
  { buildingId: 'F3', x: -3, z: 5, queue: [-0.3, 8.7], gate: [-3, 7.7] },
];
export const liftOf = (buildingId: BuildingId): LiftDef | undefined =>
  LIFTS.find((l) => l.buildingId === buildingId);

/** The lane on which vehicles cross from building to building runs straight through the side doors. */
export const LANE_Z = 11.2;
export const DOOR_WIDTH = 3.2;
export const RAMP_LENGTH = 2.6;

/** How a door opens. Conceptual designs, not any particular product. */
export type DoorKind = 'SLIDING' | 'ROLLING' | 'SECTIONAL';

export interface DoorDef {
  id: string;
  name: string;
  buildingId: BuildingId;
  side: 'west' | 'east' | 'south';
  /** Middle of the doorway in the wall, scene coordinates. */
  x: number;
  z: number;
  kind: DoorKind;
  /** Clear height of the opening, metres. */
  height: number;
  /** Simulated minutes to open fully, and to close fully. */
  openMin: number;
  closeMin: number;
  /** Minutes it stays open after the last vehicle has left the doorway. */
  holdMin: number;
  /** What lies on the other side. */
  connects: string;
}

/** Metres before a doorway at which a vehicle is detected, and the door asked to open. */
export const DOOR_SENSE_M = 4;
export const DOOR_HEIGHT = 3.4;
/** Fictional timings: a fast sliding door, a rolling shutter and a sectional loading door. */
const DOOR_TIMES: Record<DoorKind, { openMin: number; closeMin: number }> = {
  SLIDING: { openMin: 0.07, closeMin: 0.08 },
  ROLLING: { openMin: 0.12, closeMin: 0.14 },
  SECTIONAL: { openMin: 0.15, closeMin: 0.17 },
};
const SIDE_NAMES = { west: 'West', east: 'East', south: 'South' } as const;
const door = (
  buildingId: BuildingId,
  side: DoorDef['side'],
  x: number,
  z: number,
  kind: DoorKind,
  connects: string,
): DoorDef => ({
  id: `${buildingId}-${side[0]!.toUpperCase()}`,
  name: `${buildingId} ${SIDE_NAMES[side]} Door`,
  buildingId,
  side,
  x,
  z,
  kind,
  height: DOOR_HEIGHT,
  ...DOOR_TIMES[kind],
  holdMin: 0.08,
  connects,
});
const wallX = (id: BuildingId, s: -1 | 1) => {
  const b = buildingById.get(id)!;
  return b.position[0] + (s * b.width) / 2;
};
/** Middle of the shipping door and of the receiving door, floor-local. */
const DOCK_DOOR_X = -2;
const RECV_DOOR_X = 12;
export const DOORS: DoorDef[] = [
  door('F1', 'east', wallX('F1', 1), LANE_Z, 'SLIDING', 'Covered lane to Factory 2'),
  door('F2', 'west', wallX('F2', -1), LANE_Z, 'SLIDING', 'Covered lane to Factory 1'),
  door('F2', 'east', wallX('F2', 1), LANE_Z, 'ROLLING', 'Covered lane to Factory 3'),
  door('F3', 'west', wallX('F3', -1), LANE_Z, 'ROLLING', 'Covered lane to Factory 2'),
  door(
    'F3',
    'south',
    buildingById.get('F3')!.position[0] + DOCK_DOOR_X,
    buildingById.get('F3')!.depth / 2,
    'SECTIONAL',
    'Shipping dock',
  ),
  door(
    'F1',
    'south',
    buildingById.get('F1')!.position[0] + RECV_DOOR_X,
    buildingById.get('F1')!.depth / 2,
    'SECTIONAL',
    'Receiving dock',
  ),
];
export const doorById = new Map(DOORS.map((d) => [d.id, d]));
const doorOf = (b: BuildingId, side: DoorDef['side']) =>
  DOORS.find((d) => d.buildingId === b && d.side === side)!;
/** Direction out of a door. */
export const OUTWARD: Record<DoorDef['side'], Point2> = { west: [-1, 0], east: [1, 0], south: [0, 1] };

/** Where forklifts set down finished goods, and where they collect raw materials, scene coordinates. */
export const DOCK: Point3 = [doorOf('F3', 'south').x, 0, doorOf('F3', 'south').z + 4.4];
export const RECV: Point3 = [doorOf('F1', 'south').x, 0, doorOf('F1', 'south').z + 4.4];
export type DockId = 'DOCK' | 'RECV';
export const isDock = (id: string | null): id is DockId => id === 'DOCK' || id === 'RECV';
export const DOCKS: Record<DockId, Point3> = { DOCK, RECV };
/** The factory a place in the yard in front of the docks belongs to. */
const dockOf = (x: number): BuildingId => (x < buildingById.get('F2')!.position[0] ? 'F1' : 'F3');

/** Truck bays beside a dock, and the pallets one truck takes: two across and two deep. */
export const TRUCK_BAYS = 2;
export const BAY_PALLETS = 4;
export const DOCK_SPOTS = TRUCK_BAYS * BAY_PALLETS;
/** Middle of truck bay `k` of a dock, scene x. */
export const truckBayX = (dock: DockId, k: number): number => DOCKS[dock][0] + 2.725 + k * 3.8;
/** Place of pallet `i` at a dock, scene coordinates. The places of a bay lie right behind its truck. */
export const dockSpot = (i: number, dock: DockId = 'DOCK'): Point2 => {
  const k = i % DOCK_SPOTS;
  const n = k % BAY_PALLETS;
  return [
    truckBayX(dock, Math.floor(k / BAY_PALLETS)) + ((n % 2) - 0.5) * 1.25,
    DOCKS[dock][2] + (n < 2 ? 0.5 : -0.8),
  ];
};

const levelOf = (floorId: string) => Number(floorId.slice(-1));
const buildingAt = (floorId: string) => buildingById.get(floorId.slice(0, 2) as BuildingId)!;
/** Height of a floor in the scene. */
export const floorHeightOf = (floorId: string): number =>
  floorId === YARD ? 0 : (levelOf(floorId) - 1) * buildingAt(floorId).floorHeight + FLOOR_Y;

/** Building whose ground plan contains a point. */
export const buildingOver = (x: number, z: number) =>
  BUILDINGS.find(
    (b) => Math.abs(x - b.position[0]) <= b.width / 2 && Math.abs(z - b.position[1]) <= b.depth / 2,
  );

/** Height of the surface a vehicle stands on at ground level: indoors, out of doors, or on a ramp between them. */
export function groundY(x: number, z: number): number {
  if (buildingOver(x, z)) return FLOOR_Y;
  for (const d of DOORS) {
    const [ox, oz] = OUTWARD[d.side];
    const out = (x - d.x) * ox + (z - d.z) * oz;
    const side = Math.abs((x - d.x) * oz + (z - d.z) * ox);
    if (out >= 0 && out < RAMP_LENGTH && side <= DOOR_WIDTH / 2) return FLOOR_Y * (1 - out / RAMP_LENGTH);
  }
  return 0;
}

// ------------------------------------------------------------------ obstacles

export interface Obstacle {
  name: string;
  rect: Rect;
}
const at = (name: string, x: number, z: number, hx: number, hz: number): Obstacle => ({
  name,
  rect: { x0: x - hx, z0: z - hz, x1: x + hx, z1: z + hz },
});
const bollards = (x: number, zs: number[]) => zs.map((z) => at('Bollard', x, z, 0.15, 0.15));
const bench = (x: number, z: number): Obstacle => ({
  name: 'Workbench',
  rect: { x0: x - 1.15, z0: z - 0.5, x1: x + 1.15, z1: z + 1.1 },
});
const tank = (x: number, z: number, r: number): Obstacle => ({
  name: 'Tank',
  rect: { x0: x - r - 0.1, z0: z - r - 0.1, x1: x + r + 0.1, z1: z + r + 0.75 },
});

/** Fixed equipment other than machines. The scene draws it at the same coordinates. */
export const FIXTURES: Record<string, Obstacle[]> = {
  'F1-1': [
    at('Drums', -23.8, 9.5, 2.1, 0.4),
    bench(0, 9),
    bench(4, 9),
    at('Shelf', 7.6, 8.8, 1.2, 0.4),
    at('Waste bins', -17.35, 9.4, 1.0, 0.4),
    ...bollards(11.3, [-10, -4, 2, 8]),
  ],
  'F2-1': [
    ...[-20.5, -17, -13.5].map((x) => tank(x, 7.5, 1.2)),
    tank(-9.5, 7.5, 0.9),
    ...[-22, -13.7, -4.5].map((x) => at('Pipe bridge', x, -12.8, 0.15, 0.15)),
    at('Waste bins', 9.25, 3, 1.0, 0.4),
    ...bollards(11.2, [-12, -6, 0, 6]),
    { name: 'Stairs', rect: { x0: -24, z0: 13, x1: -18, z1: 19 } },
  ],
  'F2-2': [
    bench(0, 9),
    bench(4, 9),
    bench(8, 9),
    at('Shelf', 12, 9.6, 1.2, 0.4),
    at('Waste bins', 15.65, 10.5, 1.0, 0.4),
    { name: 'Stairs', rect: { x0: -24, z0: 13, x1: -18, z1: 19 } },
  ],
  'F3-1': [
    at('Drums', -26.7, -4.6, 1.8, 0.4),
    at('Waste bins', 2.65, 7.5, 1.0, 0.4),
    ...bollards(17.9, [-12, -6, 0, 6]),
  ],
  'F3-2': [
    bench(-14, 6),
    bench(-8, 6),
    bench(14, 6),
    tank(2.5, -13.5, 0.9),
    tank(5.5, -13.5, 0.9),
    at('Shelf', 19, 6.6, 1.2, 0.4),
    at('Waste bins', 8.65, 8, 1.0, 0.4),
    { name: 'Stairs', rect: { x0: -30, z0: 14.5, x1: -23, z1: 20 } },
  ],
};

const grow = (r: Rect, m: number): Rect => ({ x0: r.x0 - m, z0: r.z0 - m, x1: r.x1 + m, z1: r.z1 + m });
const EPS = 1e-6;
const holds = (r: Rect, x: number, z: number) =>
  x > r.x0 + EPS && x < r.x1 - EPS && z > r.z0 + EPS && z < r.z1 - EPS;

/** Floor kept free for people, where there are any (see people.ts, which says where that is). */
let reserved: (floorId: string) => Obstacle[] = () => [];
export const reserveFloor = (areas: typeof reserved): void => {
  reserved = areas;
};
/** With this among the placements, vehicles keep off the floor that is kept free for people. */
const WALKED = '#people';
export const WALKED_LAYOUT: PlacementMap = { [WALKED]: undefined };
const isWalked = (places?: PlacementMap): boolean => places !== undefined && WALKED in places;

/** Everything solid on a floor. */
export function obstaclesOn(floorId: string, places?: PlacementMap): Obstacle[] {
  const b = buildingAt(floorId);
  const machines = MACHINES.filter((m) => m.floorId === floorId);
  const lift = liftOf(b.id);
  return [
    ...machines.map((m) => ({ name: m.name, rect: footprintRect(placeOf(m.id, places)) })),
    ...machines.map((m) => ({ name: `Stands of ${m.name}`, rect: standsRect(m.id, places) })),
    ...(FIXTURES[floorId] ?? []),
    // crash barriers where the aisle meets the walls
    ...[-1, 1].map((s) => at('Crash barrier', s * (b.width / 2 - 0.5), b.depth / 2 - 3, 0.12, 2.1)),
    ...(lift ? [at('Goods lift', lift.x, lift.z, LIFT_HALF + 0.1, LIFT_HALF + 0.1)] : []),
    ...(isWalked(places) ? reserved(floorId) : []),
  ];
}

// ------------------------------------------------------------------ lanes on one floor

/** An area that only vehicles drive into that stop or start there: a parking bay, the front of a lift. */
interface Zone {
  rect: Rect;
  /** Vehicles drive straight in along this line. */
  x?: number;
}

/** Costs of a metre: along a lane, against it, on a line that is no lane, on one that only leads to a stop. */
const COST = { along: 1, against: 3, plain: 1.4, access: 1.8 } as const;
const TIGHT = 1.3;
/** What a turn costs, in metres. */
const TURN = 1.6;
const STEPS: Point2[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

interface Line {
  at: number;
  /** Direction of a lane, 0 for a line that is used both ways. */
  dir: -1 | 0 | 1;
  cost: number;
}

/**
 * The lanes of a floor: lines in both directions, next to each other one-way in turn, so that vehicles that meet pass
 * each other. Lines along obstacles and to stops lead where no lane fits.
 */
interface Grid {
  cols: Line[];
  rows: Line[];
  /** Per node: 0 free, 1 free but tight, 2 blocked. */
  node: Uint8Array;
  /** Per node: the zone it is in, or -1. */
  zone: Int16Array;
  /** Per node and direction: whether the next node can be reached, and the zone in between. */
  open: Uint8Array;
  openZone: Int16Array;
}

interface Plan {
  floorId: string;
  obstacles: Obstacle[];
  /** Keep-out areas for the centre of a vehicle. */
  blocked: Rect[];
  zones: Zone[];
  bounds: Rect;
  stops: Point2[];
  /** Just inside the doors at the sides. */
  doors: Point2[];
  /** Places that must be on the lines: where routes start and end. */
  ends: Point2[];
  grid: Grid;
  /** Grids for places right beside something solid, by what is given way. */
  special: Map<string, Grid>;
  paths: Map<string, Point2[] | null>;
}

const plans = new Map<string, Plan>();
const keys = new WeakMap<object, Map<string, string>>();

/** Machines on this floor that are not where they stand by default. */
function layoutKey(floorId: string, places?: PlacementMap): string {
  if (!places) return '';
  let byFloor = keys.get(places);
  if (!byFloor) keys.set(places, (byFloor = new Map()));
  let key = byFloor.get(floorId);
  if (key === undefined) {
    key = MACHINES.filter((m) => m.floorId === floorId)
      .flatMap((m) => {
        const p = places[m.id];
        return !p || (p.x === m.x && p.z === m.z && p.rotation === m.rotation)
          ? []
          : [`${m.id}:${p.x},${p.z},${p.rotation}`];
      })
      .join(';');
    if (isWalked(places)) key += WALKED;
    byFloor.set(floorId, key);
  }
  return key;
}

function zonesOn(floorId: string): Zone[] {
  const b = buildingAt(floorId);
  const bays = FLEET.filter((v) => v.floorId === floorId).map((v) => {
    const [l] = VEHICLES[v.type].size;
    const hx = (v.type === 'CART' ? BAY_PITCH.CART : BAY_PITCH.OTHER) / 2 + 0.001;
    return { x: v.x, rect: { x0: v.x - hx, x1: v.x + hx, z0: v.z - l / 2 - 1.2, z1: b.depth / 2 } };
  });
  const lift = liftOf(b.id);
  if (!lift) return bays;
  const [dx, dz] = [Math.sign(lift.gate[0] - lift.x), Math.sign(lift.gate[1] - lift.z)];
  const front: Point2 = [lift.x + dx * (LIFT_HALF + 1.3), lift.z + dz * (LIFT_HALF + 1.3)];
  return [
    ...bays,
    { rect: at('', front[0], front[1], 1.25, 1.25).rect },
    { rect: at('', lift.queue[0], lift.queue[1], 1.1, 1.1).rect },
  ];
}

/** Lanes whose direction is given, floor-local: through the doors, on the right. */
function doorLanes(floorId: string): { cols: Line[]; rows: Line[] } {
  const out: { cols: Line[]; rows: Line[] } = { cols: [], rows: [] };
  if (levelOf(floorId) > 1) return out;
  const b = buildingAt(floorId);
  for (const d of DOORS) {
    if (d.buildingId !== b.id) continue;
    for (const dir of [-1, 1] as const) {
      // Right of +x is +z; right of +z is -x.
      if (d.side === 'south')
        out.cols.push({ at: d.x - b.position[0] - dir * LANE_HALF, dir, cost: COST.along });
      else if (!out.rows.some((r) => r.dir === dir))
        out.rows.push({ at: d.z - b.position[1] + dir * LANE_HALF, dir, cost: COST.along });
    }
  }
  return out;
}

function lineUp(
  lo: number,
  hi: number,
  given: Line[],
  stops: number[],
  ends: number[],
  edges: number[],
): Line[] {
  const lanes: Line[] = given.map((g) => ({ ...g }));
  const far = (x: number, list: readonly Line[], d: number) => list.every((l) => Math.abs(l.at - x) >= d);
  const round = (x: number) => Math.round(x * 1000) / 1000;
  for (const x of stops)
    if (x >= lo && x <= hi && far(x, lanes, 0.02)) lanes.push({ at: x, dir: 0, cost: 1 });
  for (let x = lo + 0.1; x <= hi; x += 0.1)
    if (far(x, lanes, LANE_PITCH - 1e-6)) lanes.push({ at: round(x), dir: 0, cost: 1 });
  lanes.sort((p, q) => p.at - q.at);
  const fixed = new Set(given.map((g) => g.at));
  lanes.forEach((l, i) => {
    if (fixed.has(l.at)) return;
    const before = lanes[i - 1];
    const next = lanes[i + 1];
    // One way in turn. Lanes too close to pass each other run the same way.
    if (before) l.dir = l.at - before.at < LANE_PITCH - 0.02 ? before.dir : (-before.dir as 1 | -1);
    else l.dir = next && fixed.has(next.at) ? (-next.dir as 1 | -1) : 1;
    if (next && fixed.has(next.at) && next.at - l.at < LANE_PITCH - 0.02) l.dir = next.dir;
  });
  const out = [...lanes];
  for (const x of ends) if (far(x, out, 0.002)) out.push({ at: x, dir: 0, cost: COST.access });
  for (const x of edges)
    if (x >= lo && x <= hi && far(x, out, 0.3)) out.push({ at: x, dir: 0, cost: COST.plain });
  return out.sort((p, q) => p.at - q.at);
}

function buildGrid(
  plan: Pick<Plan, 'floorId' | 'bounds' | 'stops' | 'doors' | 'ends' | 'zones'>,
  rects: readonly Rect[],
  own: readonly Point2[] = [],
): Grid {
  const { bounds } = plan;
  const given = doorLanes(plan.floorId);
  const ends = [...plan.ends, ...own];
  const cols = lineUp(
    bounds.x0,
    bounds.x1,
    given.cols,
    plan.doors.map((p) => p[0]),
    ends.map((p) => p[0]),
    rects.flatMap((r) => [r.x0, r.x1]),
  );
  const rows = lineUp(
    bounds.z0,
    bounds.z1,
    given.rows,
    plan.stops.map((p) => p[1]),
    ends.map((p) => p[1]),
    rects.flatMap((r) => [r.z0, r.z1]),
  );
  const nx = cols.length;
  const n = nx * rows.length;
  const grid: Grid = {
    cols,
    rows,
    node: new Uint8Array(n),
    zone: new Int16Array(n).fill(-1),
    open: new Uint8Array(n * 4),
    openZone: new Int16Array(n * 4).fill(-1),
  };
  // Close to something solid, or where others load: only where there is no better way.
  const near = [
    ...rects.map((r) => grow(r, 0.5)),
    ...plan.stops.map(([x, z]) => at('', x, z, 1.3, 0.6).rect),
  ];
  for (let id = 0; id < n; id++) {
    const x = cols[id % nx]!.at;
    const z = rows[Math.floor(id / nx)]!.at;
    grid.node[id] = rects.some((r) => holds(r, x, z)) ? 2 : near.some((r) => holds(r, x, z)) ? 1 : 0;
    const k = plan.zones.findIndex((q) => holds(q.rect, x, z) && Math.abs((q.x ?? x) - x) < 0.0015);
    grid.zone[id] = k;
    if (k < 0 && plan.zones.some((q) => holds(q.rect, x, z))) grid.node[id] = 2;
  }
  for (let id = 0; id < n; id++) {
    if (grid.node[id] === 2) continue;
    const [i, j] = [id % nx, Math.floor(id / nx)];
    for (const d of [0, 1]) {
      const next = d === 0 ? (i + 1 < nx ? id + 1 : -1) : j + 1 < rows.length ? id + nx : -1;
      if (next < 0 || grid.node[next] === 2) continue;
      const [x0, z0] = [cols[i]!.at, rows[j]!.at];
      const [x1, z1] = [cols[next % nx]!.at, rows[Math.floor(next / nx)]!.at];
      if (rects.some((r) => crosses(r, x0, z0, x1, z1))) continue;
      const zone = plan.zones.findIndex((q) => crosses(q.rect, x0, z0, x1, z1));
      grid.open[id * 4 + d] = grid.open[next * 4 + d + 2] = 1;
      grid.openZone[id * 4 + d] = grid.openZone[next * 4 + d + 2] = zone;
    }
  }
  return grid;
}

/** Whether a stretch along one axis goes through a rectangle. */
const crosses = (r: Rect, x0: number, z0: number, x1: number, z1: number): boolean =>
  Math.max(x0, x1) > r.x0 + EPS &&
  Math.min(x0, x1) < r.x1 - EPS &&
  Math.max(z0, z1) > r.z0 + EPS &&
  Math.min(z0, z1) < r.z1 - EPS;

function planOf(floorId: string, places?: PlacementMap): Plan {
  const key = `${floorId}|${layoutKey(floorId, places)}`;
  let plan = plans.get(key);
  if (!plan) {
    if (plans.size > 40) plans.clear();
    const b = buildingAt(floorId);
    const lift = liftOf(b.id);
    const obstacles = obstaclesOn(floorId, places);
    const blocked = obstacles.map((o) => grow(o.rect, CLEARANCE));
    const stops = MACHINES.filter((m) => m.floorId === floorId).flatMap((m) =>
      (['in', 'out'] as const).map((side) => stopSpot(m.id, side, places)),
    );
    const doors = (level: typeof DOORS) =>
      level.flatMap((d) => (d.buildingId === b.id ? [inside(d, 1), inside(d, -1)] : []));
    const ground = levelOf(floorId) === 1;
    const base = {
      floorId,
      obstacles,
      blocked,
      stops,
      doors: ground ? doors(DOORS.filter((d) => d.side !== 'south')) : [],
      zones: zonesOn(floorId),
      bounds: {
        x0: -b.width / 2 + WALL,
        x1: b.width / 2 - WALL,
        z0: -b.depth / 2 + WALL,
        z1: b.depth / 2 - WALL,
      },
      ends: [
        ...stops,
        ...FLEET.filter((v) => v.floorId === floorId).map((v): Point2 => [v.x, v.z]),
        ...(lift ? [lift.queue, lift.gate] : []),
        ...(ground ? doors(DOORS) : []),
      ],
    };
    plan = { ...base, grid: buildGrid(base, blocked), special: new Map(), paths: new Map() };
    plans.set(key, plan);
  }
  return plan;
}

/** Smallest first. */
class Heap {
  private items: { cost: number; id: number }[] = [];
  get size(): number {
    return this.items.length;
  }
  push(cost: number, id: number): void {
    const a = this.items;
    let i = a.push({ cost, id }) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p]!.cost <= a[i]!.cost) break;
      [a[p], a[i]] = [a[i]!, a[p]!];
      i = p;
    }
  }
  pop(): number {
    const a = this.items;
    const top = a[0]!;
    const last = a.pop()!;
    if (a.length > 0) {
      a[0] = last;
      for (let i = 0; ;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l]!.cost < a[m]!.cost) m = l;
        if (r < a.length && a[r]!.cost < a[m]!.cost) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i]!, a[m]!];
        i = m;
      }
    }
    return top.id;
  }
}

/** Somewhere to keep out of for now, such as around a vehicle that stands in the way. */
export interface Round {
  x: number;
  z: number;
  r: number;
}

export interface PathOptions {
  /** Direction the vehicle faces at the start, as an angle from +x towards +z. Turning round costs something. */
  heading?: number;
  /** Floor-local. */
  avoid?: readonly Round[];
}

let cost = new Float64Array(0);
let before = new Int32Array(0);
/** Working memory for a search. */
function scratch(size: number): { best: Float64Array; from: Int32Array } {
  if (cost.length < size) {
    cost = new Float64Array(size);
    before = new Int32Array(size);
  }
  return { best: cost.fill(Infinity, 0, size), from: before.fill(-1, 0, size) };
}

/** Distance of a point from a stretch. */
function distanceTo(x: number, z: number, p: Point2, q: Point2): number {
  const [dx, dz] = [q[0] - p[0], q[1] - p[1]];
  const len = dx * dx + dz * dz;
  const t = len > 0 ? Math.min(1, Math.max(0, ((x - p[0]) * dx + (z - p[1]) * dz) / len)) : 0;
  return Math.hypot(x - p[0] - dx * t, z - p[1] - dz * t);
}

/**
 * Cheapest way from `a` to `b`, or to the nearest node for which `b` returns true. Ends that are on no line are
 * joined to the nodes around them.
 */
function search(
  plan: Plan,
  a: Point2,
  b: Point2 | ((x: number, z: number) => boolean),
  { heading, avoid = [] }: PathOptions,
): Point2[] | null {
  const to = typeof b === 'function' ? null : b;
  const ends = to ? [a, to] : [a];
  if (to && ends.some(([x, z]) => plan.obstacles.some((o) => holds(o.rect, x, z)))) return null;

  // Right beside something, as after a machine was moved there: let the vehicle out.
  let rects: readonly Rect[] = plan.blocked;
  let grid = plan.grid;
  const tight = plan.blocked.flatMap((r, i) => (ends.some(([x, z]) => holds(r, x, z)) ? [i] : []));
  if (tight.length > 0) {
    rects = plan.blocked.map((r, i) => (tight.includes(i) ? grow(plan.obstacles[i]!.rect, 0.05) : r));
    const key = `${tight.join()}|${ends.join()}`;
    let special = plan.special.get(key);
    if (!special) {
      if (plan.special.size > 12) plan.special.clear();
      plan.special.set(key, (special = buildGrid(plan, rects, ends)));
    }
    grid = special;
  }

  const { cols, rows, node, zone, open, openZone } = grid;
  const nx = cols.length;
  const X = (id: number) => cols[id % nx]!.at;
  const Z = (id: number) => rows[Math.floor(id / nx)]!.at;
  const allowed = plan.zones.map((q) => ends.some(([x, z]) => holds(q.rect, x, z)));
  // A vehicle that has to make room may wait in any zone but the front of a lift.
  const enter = (k: number) => k < 0 || allowed[k]!;
  const usable = (id: number) =>
    node[id] !== 2 && enter(zone[id]!) && avoid.every((o) => Math.hypot(X(id) - o.x, Z(id) - o.z) >= o.r);

  /** Nodes a place is joined to, with the distance. */
  const join = ([x, z]: Point2): { id: number; far: number }[] => {
    const i = cols.findIndex((c) => Math.abs(c.at - x) < 0.0015);
    const j = rows.findIndex((r) => Math.abs(r.at - z) < 0.0015);
    if (i >= 0 && j >= 0 && node[i + j * nx] !== 2) return [{ id: i + j * nx, far: 0 }];
    const out: { id: number; far: number }[] = [];
    for (let ci = 0; ci < nx; ci++) {
      if (Math.abs(cols[ci]!.at - x) > 2.4) continue;
      for (let rj = 0; rj < rows.length; rj++) {
        if (Math.abs(rows[rj]!.at - z) > 2.4) continue;
        const far = Math.hypot(cols[ci]!.at - x, rows[rj]!.at - z);
        const id = ci + rj * nx;
        if (far > 2.4 || !usable(id)) continue;
        out.push({ id, far });
      }
    }
    out.sort((p, q) => p.far - q.far || p.id - q.id);
    const clear = ({ id }: { id: number }) => {
      const k = Math.ceil(Math.hypot(X(id) - x, Z(id) - z) / 0.2);
      for (let s = 0; s <= k; s++) {
        const px = x + ((X(id) - x) * s) / k;
        const pz = z + ((Z(id) - z) * s) / k;
        if (rects.some((r) => holds(r, px, pz))) return false;
      }
      return true;
    };
    return out.filter(clear).slice(0, 12);
  };

  // A state is a place and the direction it was reached in, so that turns can cost something.
  const n = nx * rows.length;
  const { best, from } = scratch(n * 4);
  const heap = new Heap();
  const goals = new Map(to ? join(to).map((g) => [g.id, g.far]) : []);
  const guess = (id: number) => (to ? Math.abs(X(id) - to[0]) + Math.abs(Z(id) - to[1]) : 0);
  for (const s of join(a))
    for (let d = 0; d < 4; d++) {
      const [sx, sz] = STEPS[d]!;
      // 0 for straight on, 1 for a right angle, 2 for back.
      const turn = heading === undefined ? 0 : 1 - (sx * Math.cos(heading) + sz * Math.sin(heading));
      // Joined to a node that lies behind: it would have to turn round first.
      const back =
        heading === undefined || s.far < 0.01
          ? 0
          : 1 - ((X(s.id) - a[0]) * Math.cos(heading) + (Z(s.id) - a[1]) * Math.sin(heading)) / s.far;
      const cost = s.far * 1.5 + turn * turn * 1.4 + back * back * 1.4;
      if (cost < best[s.id * 4 + d]!) {
        best[s.id * 4 + d] = cost;
        heap.push(cost + guess(s.id), s.id * 4 + d);
      }
    }
  let found = -1;
  let least = Infinity;
  while (heap.size > 0) {
    const s = heap.pop();
    const id = s >> 2;
    const dir = s & 3;
    if (best[s]! >= least) break;
    const end = goals.get(id);
    if (end !== undefined) {
      if (best[s]! + end < least) [least, found] = [best[s]! + end, s];
      if (end === 0) break;
    } else if (!to && zone[id]! < 0 && (b as (x: number, z: number) => boolean)(X(id), Z(id))) {
      found = s;
      break;
    }
    const line = dir & 1;
    for (let d = 0; d < 4; d++) {
      if ((d ^ dir) === 2 || !open[id * 4 + d]) continue;
      const next = id + (d === 0 ? 1 : d === 1 ? nx : d === 2 ? -1 : -nx);
      if (!enter(zone[next]!) || !enter(openZone[id * 4 + d]!)) continue;
      const p: Point2 = [X(id), Z(id)];
      const q: Point2 = [X(next), Z(next)];
      if (avoid.length > 0 && avoid.some((o) => distanceTo(o.x, o.z, p, q) < o.r)) continue;
      const on = d & 1 ? cols[id % nx]! : rows[Math.floor(id / nx)]!;
      const way = d < 2 ? 1 : -1;
      const rate = on.dir === 0 ? on.cost : on.dir === way ? COST.along : COST.against;
      const length = Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]);
      const cost = best[s]! + length * rate * (node[next] === 1 ? TIGHT : 1) + ((d & 1) === line ? 0 : TURN);
      const key = next * 4 + d;
      if (cost < best[key]! - 1e-9) {
        best[key] = cost;
        from[key] = s;
        heap.push(cost + guess(next), key);
      }
    }
  }
  if (found < 0) return null;
  const path: Point2[] = [];
  for (let k = found; k >= 0; k = from[k]!) path.unshift([X(k >> 2), Z(k >> 2)]);
  path.unshift(a);
  if (to) path.push(to);
  return tidy(path);
}

/** Drops points that lie on the straight line between their neighbours. */
function tidy(path: Point2[]): Point2[] {
  const out: Point2[] = [];
  for (const p of path) {
    const a = out.at(-1);
    if (a && Math.hypot(p[0] - a[0], p[1] - a[1]) < 1e-6) continue;
    const z = out.at(-2);
    if (a && z) {
      const [ux, uz, vx, vz] = [a[0] - z[0], a[1] - z[1], p[0] - a[0], p[1] - a[1]];
      if (Math.abs(ux * vz - uz * vx) < 1e-9 && ux * vx + uz * vz > 0) out.pop();
    }
    out.push(p);
  }
  return out;
}

/** A line cut where it turns back on itself (by more than 120 degrees), so that no piece has such a turn. */
export function splitAtReversals(line: Point2[]): Point2[][] {
  const out: Point2[][] = [];
  let from = 0;
  for (let i = 1; i < line.length - 1; i++) {
    const [a, p, b] = [line[i - 1]!, line[i]!, line[i + 1]!];
    const [ux, uz, vx, vz] = [p[0] - a[0], p[1] - a[1], b[0] - p[0], b[1] - p[1]];
    if (ux * vx + uz * vz < -0.5 * Math.hypot(ux, uz) * Math.hypot(vx, vz)) {
      out.push(line.slice(from, i + 1));
      from = i;
    }
  }
  out.push(line.slice(from));
  // A piece too short to drive is left out: the next one starts where it would have.
  const len = (l: Point2[]) =>
    l.reduce((n, q, i) => (i ? n + Math.hypot(q[0] - l[i - 1]![0], q[1] - l[i - 1]![1]) : 0), 0);
  for (let i = 0; i < out.length && out.length > 1; i++) {
    if (len(out[i]!) >= 0.05) continue;
    if (i + 1 < out.length) out[i + 1]![0] = out[i]![0]!;
    else out[i - 1]![out[i - 1]!.length - 1] = out[i]!.at(-1)!;
    out.splice(i--, 1);
  }
  return out;
}

/** Way across a floor that touches nothing, or null if there is none. Floor-local. */
export function findPath(
  floorId: string,
  a: Point2,
  b: Point2,
  places?: PlacementMap,
  options: PathOptions = {},
): Point2[] | null {
  const plan = planOf(floorId, places);
  if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.02) return [a];
  if (options.avoid?.length) return search(plan, a, b, options);
  const turn = options.heading === undefined ? null : Math.round(options.heading / (Math.PI / 4)) & 7;
  // Not rounded: what is found must not depend on what was looked for before.
  const key = `${a.join()}>${b.join()}@${turn ?? ''}`;
  let path = plan.paths.get(key);
  if (path === undefined) {
    path = search(plan, a, b, { heading: turn === null ? undefined : turn * (Math.PI / 4) });
    if (plan.paths.size > 2000) plan.paths.clear();
    plan.paths.set(key, path);
  }
  return path;
}

/** Way to the nearest place on a lane that suits, for a vehicle that has to make room. Floor-local. */
export function findRefuge(
  floorId: string,
  a: Point2,
  suits: (x: number, z: number) => boolean,
  places: PlacementMap | undefined,
  options: PathOptions,
): Point2[] | null {
  return search(planOf(floorId, places), a, suits, options);
}

/** Whether a vehicle that goes this way here drives along a lane, where it may meet nobody coming the other way. */
function inLane(floorId: string, [x, z]: Point2, dx: number, dz: number, places?: PlacementMap): boolean {
  const { cols, rows } = planOf(floorId, places).grid;
  const on = (lines: Line[], at: number, way: number) =>
    lines.some((l) => l.dir === way && Math.abs(l.at - at) < 0.03);
  if (Math.abs(dz) < 0.02) return on(rows, z, Math.sign(dx));
  if (Math.abs(dx) < 0.02) return on(cols, x, Math.sign(dz));
  return false;
}

/** What stands in the way of a vehicle at a point, floor-local. */
export function obstacleAt(
  floorId: string,
  [x, z]: Point2,
  places?: PlacementMap,
  margin = 0.45,
): string | null {
  return planOf(floorId, places).obstacles.find((o) => holds(grow(o.rect, margin), x, z))?.name ?? null;
}

// ------------------------------------------------------------------ routes

/** A place a vehicle can be. Floor-local, or scene coordinates in the yard. */
export interface Place {
  floorId: string;
  x: number;
  z: number;
}

export interface RouteLeg {
  kind: 'drive' | 'lift';
  /** Scene coordinates, at the height of the wheels. */
  path: Point3[];
  length: number;
  start: Place;
  end: Place;
  /** Stretches off the lanes, in metres from the start. Whoever enters one must be able to leave it again. */
  narrow: [from: number, to: number][];
  /** Lift used, and the floors. */
  lift?: { buildingId: BuildingId; from: string; to: string };
}

export interface Route {
  legs: RouteLeg[];
  length: number;
}

export class RouteError extends Error {}

const lengthOf = (path: readonly (readonly number[])[]) =>
  path.slice(1).reduce((n, p, i) => n + Math.hypot(...p.map((v, k) => v - path[i]![k]!)), 0);
export const pathLength = (path: readonly Point3[]): number => lengthOf(path);

const worldOf = (floorId: string, [x, z]: Point2): Point2 => {
  const [bx, bz] = buildingAt(floorId).position;
  return [x + bx, z + bz];
};
export function toWorld(p: Place): Point3 {
  if (p.floorId === YARD) return [p.x, groundY(p.x, p.z), p.z];
  const [x, z] = worldOf(p.floorId, [p.x, p.z]);
  return [x, floorHeightOf(p.floorId), z];
}

/** Just inside a door, floor-local, on the lane of those who go in the direction `dir` along the axis of the door. */
function inside(d: DoorDef, dir: 1 | -1): Point2 {
  const b = buildingById.get(d.buildingId)!;
  const [ox, oz] = OUTWARD[d.side];
  const round = (n: number) => Math.round(n * 1000) / 1000;
  const [x, z] = d.side === 'south' ? [d.x - dir * LANE_HALF, d.z] : [d.x, d.z + dir * LANE_HALF];
  return [round(x - ox * 1.5 - b.position[0]), round(z - oz * 1.5 - b.position[1])];
}

/** Rounds the corners of a line: less where a long vehicle, that cuts them some more, would touch something. */
function rounded(line: Point2[], free: (p: Point2) => boolean): Point2[] {
  const out: Point2[] = [line[0]!];
  for (let i = 1; i < line.length - 1; i++) {
    const [a, p, b] = [line[i - 1]!, line[i]!, line[i + 1]!];
    const la = Math.hypot(p[0] - a[0], p[1] - a[1]);
    const lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    let r = Math.min(CORNER, la / 2, lb / 2);
    const [ix, iz] = [(a[0] - p[0]) / la + (b[0] - p[0]) / lb, (a[1] - p[1]) / la + (b[1] - p[1]) / lb];
    const inner = Math.hypot(ix, iz);
    if (inner > 0.1) {
      const cut = r * 0.25 + 0.28 / inner;
      if (!free([p[0] + ix * cut, p[1] + iz * cut])) r = Math.min(r, 0.2);
    }
    if (r < 0.05) {
      out.push(p);
      continue;
    }
    const s: Point2 = [p[0] + ((a[0] - p[0]) * r) / la, p[1] + ((a[1] - p[1]) * r) / la];
    const e: Point2 = [p[0] + ((b[0] - p[0]) * r) / lb, p[1] + ((b[1] - p[1]) * r) / lb];
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      const u = 1 - t;
      out.push([
        u * u * s[0] + 2 * u * t * p[0] + t * t * e[0],
        u * u * s[1] + 2 * u * t * p[1] + t * t * e[1],
      ]);
    }
  }
  out.push(line.at(-1)!);
  return out.filter((p, i) => i === 0 || Math.hypot(p[0] - out[i - 1]![0], p[1] - out[i - 1]![1]) > 1e-3);
}

/** The stretches of a path that are off the lanes. */
function offLanes(
  path: readonly Point3[],
  upstairs: string | null,
  places?: PlacementMap,
): [number, number][] {
  const out: [number, number][] = [];
  let d = 0;
  for (let i = 1; i < path.length; i++) {
    const [p, q] = [path[i - 1]!, path[i]!];
    const len = lengthOf([p, q]);
    if (len < 1e-9) continue;
    const [x, z] = [(p[0] + q[0]) / 2, (p[2] + q[2]) / 2];
    const over = buildingOver(x, z);
    const [dx, dz] = [(q[0] - p[0]) / len, (q[2] - p[2]) / len];
    const lane = over
      ? inLane(upstairs ?? over.floors[0]!.id, [x - over.position[0], z - over.position[1]], dx, dz, places)
      : Math.abs(dz) < 0.02 || Math.abs(dx) < 0.02;
    if (!lane) {
      const last = out.at(-1);
      // A short piece of lane between two such stretches is no place to wait.
      if (last && d - last[1] < 1.5) last[1] = d + len;
      else out.push([d, d + len]);
    }
    d += len;
  }
  return out;
}

/** Puts a line on the ground. Points are added where a ramp begins and ends. */
function onGround(line: Point2[]): Point3[] {
  const out: Point3[] = [];
  line.forEach((q, i) => {
    const p = line[i - 1];
    const cuts: number[] = [];
    if (p)
      for (const d of DOORS) {
        const k = d.side === 'south' ? 1 : 0;
        const s = d.side === 'west' ? -1 : 1;
        for (const edge of [0, RAMP_LENGTH]) {
          const t = ((k === 0 ? d.x : d.z) + s * edge - p[k]) / (q[k] - p[k]);
          if (!(t > 1e-4 && t < 1 - 1e-4)) continue;
          const across = k === 0 ? p[1] + (q[1] - p[1]) * t - d.z : p[0] + (q[0] - p[0]) * t - d.x;
          if (Math.abs(across) <= DOOR_WIDTH / 2) cuts.push(t);
        }
      }
    for (const t of cuts.sort((x, y) => x - y)) {
      const [x, z] = [p![0] + (q[0] - p![0]) * t, p![1] + (q[1] - p![1]) * t];
      out.push([x, groundY(x, z), z]);
    }
    out.push([q[0], groundY(q[0], q[1]), q[1]]);
  });
  return out;
}

const ORDER: BuildingId[] = ['F1', 'F2', 'F3'];

/** The door through which to leave the yard. */
function doorFrom(a: Place, target: BuildingId): DoorDef {
  const dock = doorOf(dockOf(a.x), 'south');
  if (a.z > dock.z - 1) return dock;
  // Between two buildings: into the one on the way.
  const east = ORDER.findIndex((b) => buildingById.get(b)!.position[0] > a.x);
  return ORDER.indexOf(target) >= east ? doorOf(ORDER[east]!, 'west') : doorOf(ORDER[east - 1]!, 'east');
}

export interface RouteOptions {
  /** Direction the vehicle faces at the start. */
  heading?: number;
  /** Around what to drive, in scene coordinates. */
  avoid?: readonly (Round & { level: number })[];
  /** Doors that cannot be passed, by id. */
  closed?: readonly string[];
}

const routes = new Map<string, Route | RouteError>();
const allKeys = new WeakMap<object, string>();
let noPlaces: string | null = null;
/** What routes depend on of where the machines stand, on all floors. */
function layoutKeys(places?: PlacementMap): string {
  const make = () => BUILDINGS.flatMap((x) => x.floors.map((f) => layoutKey(f.id, places))).join('|');
  if (!places) return (noPlaces ??= make());
  let key = allKeys.get(places);
  if (key === undefined) allKeys.set(places, (key = make()));
  return key;
}

/** The way from one place to another. Throws a RouteError that says what is wrong if there is none. */
export function planRoute(a: Place, b: Place, places?: PlacementMap, options: RouteOptions = {}): Route {
  if (options.avoid?.length) return buildRoute(a, b, places, options);
  const closed = options.closed?.length ? [...options.closed].sort().join(',') : '';
  const id = (p: Place) => `${p.floorId}:${p.x}:${p.z}`;
  const heading =
    options.heading === undefined
      ? undefined
      : (Math.round(options.heading / (Math.PI / 4)) & 7) * (Math.PI / 4);
  const key = [id(a), id(b), heading?.toFixed(1) ?? '', closed, layoutKeys(places)].join('|');
  let route = routes.get(key);
  if (!route) {
    try {
      route = buildRoute(a, b, places, { heading, closed: options.closed });
    } catch (error) {
      if (!(error instanceof RouteError)) throw error;
      route = error;
    }
    if (routes.size > 4000) routes.clear();
    routes.set(key, route);
  }
  if (route instanceof RouteError) throw route;
  return route;
}

/** A stretch that is driven, in scene coordinates. `floorId` is a floor upstairs, or null at ground level. */
function driveLeg(line: Point2[], start: Place, end: Place, places?: PlacementMap): RouteLeg {
  const upstairs = end.floorId !== YARD && levelOf(end.floorId) > 1 ? end.floorId : null;
  const free = ([x, z]: Point2) =>
    checkPoint([x, upstairs ? floorHeightOf(upstairs) : groundY(x, z), z], places) === null;
  const flat = rounded(line, free);
  const path = upstairs ? flat.map(([x, z]): Point3 => [x, floorHeightOf(upstairs), z]) : onGround(flat);
  const round = path.map((p) => p.map((v) => Math.round(v * 1000) / 1000) as Point3);
  return {
    kind: 'drive',
    path: round,
    length: lengthOf(round),
    start,
    end,
    narrow: offLanes(round, upstairs, places),
  };
}

/** Way out of the way: to the nearest place on the same floor that suits. Null if there is none. */
export function planRefuge(
  a: Place,
  suits: (x: number, z: number) => boolean,
  places?: PlacementMap,
  options: RouteOptions = {},
): RouteLeg | null {
  if (a.floorId === YARD) return null;
  const [bx, bz] = buildingAt(a.floorId).position;
  const path = findRefuge(a.floorId, [a.x, a.z], (x, z) => suits(x + bx, z + bz), places, {
    heading: options.heading,
    avoid: localRounds(a.floorId, options.avoid),
  });
  if (!path || path.length < 2) return null;
  const [x, z] = path.at(-1)!;
  return driveLeg(
    path.map((p) => worldOf(a.floorId, p)),
    a,
    { floorId: a.floorId, x, z },
    places,
  );
}

const localRounds = (floorId: string, list: RouteOptions['avoid'] = []): Round[] => {
  const b = buildingAt(floorId);
  return list
    .filter((o) => o.level === levelOf(floorId))
    .map((o) => ({ x: o.x - b.position[0], z: o.z - b.position[1], r: o.r }));
};

function buildRoute(a: Place, b: Place, places: PlacementMap | undefined, options: RouteOptions): Route {
  const legs: RouteLeg[] = [];
  let line: Point2[] = [];
  let cur: Place = a;
  let start: Place = a;
  let facing = options.heading;
  /** A door that is out of service leaves no way through it. */
  const through = (d: DoorDef): DoorDef => {
    if (options.closed?.includes(d.id)) throw new RouteError(`${d.name} is out of service`);
    return d;
  };

  const walk = (to: Point2) => {
    const path = findPath(cur.floorId, [cur.x, cur.z], to, places, {
      heading: facing,
      avoid: localRounds(cur.floorId, options.avoid),
    });
    if (!path) {
      const where = `${buildingAt(cur.floorId).name}, floor ${levelOf(cur.floorId)}`;
      const hit =
        obstacleAt(cur.floorId, to, places, 0) ?? obstacleAt(cur.floorId, [cur.x, cur.z], places, 0);
      throw new RouteError(
        hit
          ? `${hit} stands where a vehicle has to stop (${where})`
          : `Equipment leaves no way across the floor (${where})`,
      );
    }
    line.push(...path.map((p) => worldOf(cur.floorId, p)));
    cur = { ...cur, x: to[0], z: to[1] };
    facing = undefined;
  };
  /** Ends the stretch that is being collected. */
  const finish = (end: Place) => {
    const way = tidy(line);
    line = [];
    if (way.length < 2) return;
    // A vehicle cannot drive round a turn back the way it came: it stops there and turns on the spot.
    for (const piece of splitAtReversals(way)) legs.push(driveLeg(piece, start, end, places));
    start = end;
  };
  const ride = (to: string) => {
    const b = buildingAt(to);
    const lift = liftOf(b.id);
    if (!lift) throw new RouteError(`${b.name} has no goods lift`);
    const from = cur.floorId;
    walk(lift.queue);
    finish(cur);
    const [qx, qz] = worldOf(to, lift.queue);
    const [gx, gz] = worldOf(to, lift.gate);
    const [x, z] = worldOf(to, [lift.x, lift.z]);
    const [y0, y1] = [floorHeightOf(from), floorHeightOf(to)];
    const path: Point3[] = [
      [qx, y0, qz],
      [gx, y0, gz],
      [x, y0, z],
      [x, y1, z],
      [gx, y1, gz],
    ];
    cur = { floorId: to, x: lift.gate[0], z: lift.gate[1] };
    facing = Math.atan2(gz - z, gx - x);
    legs.push({
      kind: 'lift',
      path,
      length: lengthOf(path),
      start,
      end: cur,
      narrow: [],
      lift: { buildingId: b.id, from, to },
    });
    start = cur;
  };

  if (a.floorId !== b.floorId || a.floorId === YARD) {
    const target = b.floorId === YARD ? dockOf(b.x) : (b.floorId.slice(0, 2) as BuildingId);
    if (a.floorId === YARD && b.floorId === YARD) {
      line.push([a.x, a.z], [b.x, b.z]);
      finish(b);
      return { legs, length: legs.reduce((n, l) => n + l.length, 0) };
    }
    if (a.floorId === YARD) {
      const door = through(doorFrom(a, target));
      const dir = door.side === 'west' ? 1 : -1;
      const [x, z] = inside(door, dir);
      const [wx, wz] = worldOf(`${door.buildingId}-1`, [x, z]);
      line.push([a.x, a.z]);
      // Onto the lane first.
      if (door.side === 'south') {
        if (a.z - door.z > 3) line.push([wx, Math.max(door.z + 1.5, a.z - 2)]);
      } else if (Math.abs(a.z - wz) > 0.02 && Math.abs(a.x - door.x) > 3.5) line.push([a.x + dir * 2, wz]);
      line.push([wx, wz]);
      cur = { floorId: `${door.buildingId}-1`, x, z };
    } else if (levelOf(a.floorId) > 1) ride(`${a.floorId.slice(0, 2)}-1`);

    for (let i = ORDER.indexOf(cur.floorId.slice(0, 2) as BuildingId); ORDER[i] !== target;) {
      const step = ORDER.indexOf(target) > i ? 1 : -1;
      const [leave, enter] = step > 0 ? (['east', 'west'] as const) : (['west', 'east'] as const);
      walk(inside(through(doorOf(ORDER[i]!, leave)), step));
      i += step;
      const [x, z] = inside(through(doorOf(ORDER[i]!, enter)), step);
      cur = { floorId: `${ORDER[i]}-1`, x, z };
      facing = step > 0 ? 0 : Math.PI;
    }
    if (b.floorId === YARD) {
      const door = through(doorOf(target, 'south'));
      walk(inside(door, 1));
      line.push([door.x - LANE_HALF, b.z - 2], [b.x, b.z]);
      finish(b);
      return { legs, length: legs.reduce((n, l) => n + l.length, 0) };
    }
    if (levelOf(b.floorId) > 1) ride(b.floorId);
  }
  walk([b.x, b.z]);
  finish(b);
  return { legs, length: legs.reduce((n, l) => n + l.length, 0) };
}

/** Place of a point in the scene. */
export function placeAt([x, y, z]: Point3): Place {
  const round = (n: number) => Math.round(n * 1000) / 1000;
  const over = buildingOver(x, z);
  if (!over) return { floorId: YARD, x: round(x), z: round(z) };
  const floor = over.floors.reduce((a, b) =>
    Math.abs(floorHeightOf(b.id) - y) < Math.abs(floorHeightOf(a.id) - y) ? b : a,
  );
  return { floorId: floor.id, x: round(x - over.position[0]), z: round(z - over.position[1]) };
}

/** Point `d` metres along a path, and the direction there. */
export function pointAlong(path: readonly Point3[], d: number): { point: Point3; dir: Point3 } {
  let left = Math.max(0, d);
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1]!, path[i]!];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (left <= len || i === path.length - 1) {
      const t = len > 0 ? Math.min(1, left / len) : 0;
      return {
        point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
        dir: [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      };
    }
    left -= len;
  }
  return { point: path[0]!, dir: [1, 0, 0] };
}

// ------------------------------------------------------------------ checks

export interface GroundIssue {
  at: Point3;
  problem: string;
}

/**
 * Checks that a path stays on the ground: on a floor, on a ramp, in the yard, or on a lift platform; never through a
 * wall, a machine or the air. Returns nothing when it does.
 */
export function checkPath(path: readonly Point3[], places?: PlacementMap): GroundIssue[] {
  const issues: GroundIssue[] = [];
  for (let i = 1; i < path.length; i++) {
    const [p, q] = [path[i - 1]!, path[i]!];
    const n = Math.max(1, Math.ceil(lengthOf([p, q]) / 0.25));
    for (let k = 0; k <= n; k++) {
      const spot = p.map((v, j) => v + ((q[j]! - v) * k) / n) as Point3;
      const problem = checkPoint(spot, places);
      if (problem) issues.push({ at: spot, problem });
    }
  }
  return issues;
}

/** What is wrong with a vehicle's centre being at a point in the scene, or null. */
export function checkPoint([x, y, z]: Point3, places?: PlacementMap): string | null {
  const over = buildingOver(x, z);
  if (!over) return Math.abs(y - groundY(x, z)) > 0.02 ? 'off the ground' : null;
  const [lx, lz] = [x - over.position[0], z - over.position[1]];
  const lift = liftOf(over.id);
  // On the platform, at any height between the floors.
  if (lift && Math.abs(lx - lift.x) <= LIFT_HALF && Math.abs(lz - lift.z) <= LIFT_HALF) return null;
  const floor = over.floors.find((f) => Math.abs(floorHeightOf(f.id) - y) < 0.02);
  if (!floor) return 'off the floor';
  if (Math.abs(lx) > over.width / 2 - 0.6 || Math.abs(lz) > over.depth / 2 - 0.6) {
    const door = DOORS.some(
      (d) =>
        floor.level === 1 &&
        d.buildingId === over.id &&
        Math.abs(d.side === 'south' ? x - d.x : z - d.z) < DOOR_WIDTH / 2 - 0.4,
    );
    if (!door) return 'through a wall';
  }
  if (lift && Math.hypot(lx - lift.x, lz - lift.z) < 3.1) return null;
  const hit = obstacleAt(floor.id, [lx, lz], places, 0.42);
  return hit ? `through ${hit}` : null;
}

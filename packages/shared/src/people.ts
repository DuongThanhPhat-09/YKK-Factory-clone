/**
 * The people of the visual simulation: where they can walk, where they stand, and what they do there. All of them are
 * fictional, and so are their rounds; they stand for no real person, uniform or way of working.
 */
import { buildingById } from './plant';
import { distanceAt, lengthOf, type MotionBody, type MotionStep } from './motion';
import { DOCK, type Obstacle, type Point2, type Point3, RECV, reserveFloor, toWorld, YARD } from './nav';
import type { Rect } from './types';

export type Activity =
  'WALKING' | 'MACHINE_INSPECTION' | 'MATERIAL_HANDLING' | 'PACKING_ASSISTANCE' | 'IDLE' | 'REST';

/** What somebody does where they stand. PICK and PLACE are the two halves of carrying something elsewhere. */
export type Doing = 'INSPECT' | 'PICK' | 'PLACE' | 'PACK' | 'IDLE' | 'REST';

/** Half the room a person takes up, with their arms, and half of that when they stand still. */
export const PERSON_R = 0.3;
/** Walking speed, metres a minute: 1.25 m/s on the screen at normal speed. */
export const WALK_SPEED = 20;
/** How far from the middle of a walkway people keep to the right, so that two can pass each other. */
export const KEEP_RIGHT = 0.31;
/** Width of a painted walkway. */
export const WALKWAY = 1.3;
export const NARROW = 0.84;

/** Small tables between which people carry boxes: size along the wall, depth, height of the top. */
export const TABLE = { width: 0.7, depth: 0.5, height: 0.86 } as const;
/** Distance between somebody at a table and the middle of it. */
const REACH = 0.62;
/** Benches: length, depth, height of the seat, and how far behind somebody in front of it the seat is. */
export const BENCH = { width: 1.8, depth: 0.42, height: 0.46, behind: 0.36 } as const;

type Facing = 'n' | 's' | 'e' | 'w';
const HEADING: Record<Facing, number> = { e: 0, s: Math.PI / 2, w: Math.PI, n: -Math.PI / 2 };

/** A place to stand, with what somebody there looks at. Floor-local; in the yard, scene coordinates. */
export interface Spot2 {
  at: Point2;
  face: Facing;
  /** What is there: a small table, a packing table or a bench. They are drawn, and solid. */
  has?: 'table' | 'packing' | 'bench';
  /** The machine whose products come to this table: something is packed there only while it produces. */
  from?: string;
}

export interface Walks {
  /** Lines people walk along. Where one begins or ends on another, they are connected. */
  paths: Point2[][];
  /** The same where there is room for only one person. */
  narrow?: Point2[][];
  /** Where walkways cross the lanes of vehicles. Nobody stops there. */
  crossings: Rect[];
  spots: Record<string, Spot2>;
}

const cross = (x: number, z0: number, z1: number): Rect => ({ x0: x - 0.8, x1: x + 0.8, z0, z1 });
const across = (z: number, x0: number, x1: number): Rect => ({ x0, x1, z0: z - 0.8, z1: z + 0.8 });

const [dockX, , dockZ] = DOCK;
const [recvX, , recvZ] = RECV;

export const WALKS: Readonly<Record<string, Walks>> = {
  'F1-1': {
    paths: [
      [
        [-23, -15.5],
        [14.2, -15.5],
      ],
      [
        [-4.9, -15.5],
        [-4.9, -4.4],
      ],
      [
        [9.7, -15.5],
        [9.7, 7.1],
      ],
      [
        [9.7, -3.75],
        [4.6, -3.75],
      ],
      [
        [9.7, -6.2],
        [14.5, -6.2],
      ],
    ],
    crossings: [
      cross(-4.9, -9.4, -6.6),
      cross(9.7, -9.4, -7.9),
      cross(9.7, 2.1, 3.6),
      across(-3.75, 6.2, 8.7),
      across(-6.2, 11.9, 13.3),
    ],
    spots: {
      prep: { at: [-23, -14.35], face: 's' },
      tableA: { at: [-18.9, -14.4], face: 's', has: 'table' },
      form1: { at: [-14.5, -14.25], face: 's' },
      form2: { at: [-5.65, -12.2], face: 'w' },
      assy2: { at: [-4.9, -3.75], face: 's' },
      surf: { at: [2, -14.25], face: 's' },
      tableB: { at: [7.2, -14.4], face: 's', has: 'table' },
      watch: { at: [-10.6, -15.8], face: 's' },
      rest1: { at: [12.6, -16.9], face: 's', has: 'bench' },
      assy1: { at: [4, -3.75], face: 's' },
      tableC: { at: [8.9, -0.6], face: 'w', has: 'table' },
      rack: { at: [15, -6.2], face: 'e' },
      shelf: { at: [7.6, 7.8], face: 's' },
      tableD: { at: [14.2, -14.6], face: 'e', has: 'table' },
    },
  },
  'F2-2': {
    paths: [
      [
        [-19.5, -15.6],
        [19.5, -15.6],
      ],
      [
        [0.6, -15.6],
        [0.6, -4.6],
        [-1.6, -4.6],
      ],
      [
        [17, -15.6],
        [17, -10],
      ],
    ],
    crossings: [cross(0.6, -9.3, -3.9)],
    spots: {
      creel: { at: [-19.5, -11.35], face: 's' },
      loom1: { at: [-7.85, -12.2], face: 'w' },
      loom2: { at: [0.62, -12.4], face: 'w' },
      loom3: { at: [6, -14.5], face: 's' },
      loom5: { at: [-2.5, -4.6], face: 's' },
      watch: { at: [-15, -16], face: 's' },
      tableA: { at: [-6.7, -14.6], face: 's', has: 'table' },
      tableB: { at: [11, -14.4], face: 's', has: 'table' },
      tcl: { at: [17, -8.95], face: 's' },
      rest1: { at: [13.6, -16.9], face: 's', has: 'bench' },
    },
  },
  'F2-1': {
    paths: [
      [
        [-19, -15.8],
        [10, -15.8],
      ],
      [
        [-14.1, -15.8],
        [-14.1, -13.5],
      ],
      [
        [10, -15.8],
        [10, 1.4],
      ],
      [
        [10, -4.7],
        [3, -4.7],
      ],
      [
        [-6, -15.8],
        [-6, -12.4],
      ],
    ],
    crossings: [across(-4.7, 6.8, 8.4)],
    spots: {
      dye1: { at: [-18, -14.75], face: 's' },
      dye1e: { at: [-14.65, -12.2], face: 'w' },
      dye2: { at: [-9.5, -14.75], face: 's' },
      dye2e: { at: [-6.1, -11.8], face: 'w' },
      tableA: { at: [-3.2, -14.5], face: 's', has: 'table' },
      dry1: { at: [3, -14.15], face: 's' },
      watch: { at: [-12, -16.1], face: 's' },
      rest1: { at: [6.4, -17.1], face: 's', has: 'bench' },
      tableB: { at: [9.2, -13.4], face: 'w', has: 'table' },
      rack: { at: [11.75, -3], face: 'e' },
      rack2: { at: [11.75, -9], face: 'e' },
      dry2: { at: [3, -4.7], face: 's' },
      tableC: { at: [9.2, 0.6], face: 'w', has: 'table' },
    },
  },
  'F3-1': {
    paths: [
      [
        [-21.8, -18],
        [17.5, -18],
      ],
      [
        [-21.8, -18],
        [-21.8, -15.5],
      ],
      [
        [-4.6, -18],
        [-4.6, -15.5],
      ],
      [
        [18.75, -17.6],
        [18.75, 6.6],
      ],
      [
        [17.5, -18],
        [18.75, -17.6],
      ],
    ],
    narrow: [
      // metal line, along the west wall and over to the chain machine
      [
        [-28.4, 7],
        [-28.4, -3.55],
        [-19.9, -3.55],
        [-19.9, -1.3],
        [-15.4, -1.3],
      ],
      // packing cell, west of the packers
      [
        [7, -6.6],
        [7, 6],
      ],
    ],
    crossings: [{ x0: -23.3, x1: -19.1, z0: -4.4, z1: -1.75 }, cross(7, -3.1, -1.8), cross(7, 2.3, 3.9)],
    spots: {
      cfm1: { at: [-22.3, -15.5], face: 'w' },
      cch: { at: [-17, -14.75], face: 's' },
      tableA: { at: [-12.8, -15.2], face: 's', has: 'table' },
      cin: { at: [-9, -14.65], face: 's' },
      fin: { at: [-3.05, -15.2], face: 'e' },
      tableB: { at: [4, -16.2], face: 's', has: 'table' },
      watch: { at: [-20, -18.3], face: 's' },
      rest1: { at: [9.2, -18.7], face: 's', has: 'bench' },
      rack: { at: [19.35, -4], face: 'e' },
      rack2: { at: [19.35, 3], face: 'e' },
      tableE: { at: [18.15, -15.2], face: 'w', has: 'table' },
      tableF: { at: [18.15, 2.9], face: 'w', has: 'table' },
      wait: { at: [18.3, -9], face: 'w' },
      mel1: { at: [-27.55, -1.5], face: 'e' },
      mel2: { at: [-27.55, 4.2], face: 'e' },
      tableM: { at: [-28.2, 7.4], face: 's', has: 'table' },
      mch: { at: [-17, -0.95], face: 's' },
      tableN: { at: [-14.9, -1.2], face: 'e', has: 'table' },
      rest2: { at: [-28.35, 1.6], face: 'e', has: 'bench' },
      pck1: { at: [8, -4.9], face: 'e' },
      pck2: { at: [7.95, 0], face: 'e' },
      lbl: { at: [8.25, 5.9], face: 'e' },
      pack: { at: [7.5, -6.2], face: 'e', has: 'packing', from: 'PCK-01' },
    },
  },
  'F3-2': {
    paths: [
      [
        [-21, -15.5],
        [22.5, -15.5],
      ],
      [
        [-21, -15.5],
        [-21, -10],
      ],
      [
        [-15, -15.5],
        [-15, -9.6],
      ],
      [
        [-7, -15.5],
        [-7, -9.5],
      ],
      [
        [8, -15.5],
        [8, -10],
      ],
      [
        [17, -15.5],
        [17, -10],
      ],
      [
        [22.5, -15.5],
        [22.5, -9.6],
      ],
      [
        [22.5, -10.6],
        [26.9, -10.6],
        [26.9, -5],
      ],
    ],
    crossings: [],
    spots: {
      cfm3: { at: [-21.35, -10], face: 'w' },
      cch: { at: [-15, -8.55], face: 's' },
      cin: { at: [-7, -8.45], face: 's' },
      tableA: { at: [-11, -14.4], face: 's', has: 'table' },
      tableB: { at: [-18.3, -11.3], face: 's', has: 'table' },
      watch: { at: [-3, -15.8], face: 's' },
      rest1: { at: [-1, -17.2], face: 's', has: 'bench' },
      pel: { at: [8, -13.2], face: 'w' },
      vmd1: { at: [8.55, -10], face: 'e' },
      vmd1e: { at: [16.45, -10], face: 'w' },
      tableC: { at: [12.5, -13.6], face: 's', has: 'table' },
      vch: { at: [22.5, -8.55], face: 's' },
      vche: { at: [25.8, -6.4], face: 'w' },
      tableD: { at: [19.6, -13.6], face: 's', has: 'table' },
      rest2: { at: [13.6, -17.2], face: 's', has: 'bench' },
    },
  },
  // Beside the docks, away from where trucks and forklifts drive.
  [YARD]: {
    paths: [
      [
        [dockX - 8, dockZ - 2.2],
        [dockX - 3.4, dockZ - 2.2],
      ],
      [
        [recvX - 8, recvZ - 2.2],
        [recvX - 3.4, recvZ - 2.2],
      ],
    ],
    crossings: [],
    spots: {
      dock: { at: [dockX - 3, dockZ - 1.6], face: 'e' },
      dockT: { at: [dockX - 5, dockZ - 2.7], face: 'n', has: 'table' },
      dockU: { at: [dockX - 8, dockZ - 2.2], face: 'w', has: 'table' },
      dockR: { at: [dockX - 6.6, dockZ - 3], face: 's', has: 'bench' },
      recv: { at: [recvX - 3, recvZ - 1.6], face: 'e' },
      recvT: { at: [recvX - 5, recvZ - 2.7], face: 'n', has: 'table' },
      recvU: { at: [recvX - 8, recvZ - 2.2], face: 'w', has: 'table' },
      recvR: { at: [recvX - 6.6, recvZ - 3], face: 's', has: 'bench' },
    },
  },
};

// ------------------------------------------------------------------ who there is

export interface Task {
  spot: string;
  do: Doing;
  /** Minutes it takes, more or less. */
  min: number;
}
export interface PersonDef {
  id: string;
  departmentId: string;
  floorId: string;
  /** What they do, over and over. */
  round: Task[];
}

const inspect = (spot: string, min = 0.9): Task => ({ spot, do: 'INSPECT', min });
const pick = (spot: string): Task => ({ spot, do: 'PICK', min: 0.15 });
const put = (spot: string): Task => ({ spot, do: 'PLACE', min: 0.15 });
const idle = (spot: string, min = 0.5): Task => ({ spot, do: 'IDLE', min });
const pack = (spot: string, min = 0.9): Task => ({ spot, do: 'PACK', min });
const rest = (spot: string, min = 1.5): Task => ({ spot, do: 'REST', min });

/** Every box that is picked up is put down again in the same round, and is back where it was at the end of it. */
export const PEOPLE: readonly PersonDef[] = (
  [
    [
      'SLD',
      'F1-1',
      [
        inspect('prep'),
        pick('tableA'),
        put('tableB'),
        inspect('surf'),
        inspect('assy2', 1.1),
        inspect('form2'),
        idle('watch'),
        inspect('form1'),
        pick('tableB'),
        put('tableA'),
        rest('rest1'),
      ],
    ],
    [
      'WH1',
      'F1-1',
      [
        inspect('rack', 1.1),
        pick('tableD'),
        put('tableC'),
        inspect('assy1'),
        inspect('shelf'),
        pick('tableC'),
        put('tableD'),
        idle('rack', 0.3),
      ],
    ],
    [
      'WH1',
      YARD,
      [
        inspect('recv', 1.1),
        pick('recvT'),
        put('recvU'),
        idle('recv'),
        pick('recvU'),
        put('recvT'),
        rest('recvR'),
      ],
    ],
    [
      'WVG',
      'F2-2',
      [
        inspect('creel'),
        inspect('loom1', 1.1),
        pick('tableA'),
        put('tableB'),
        inspect('loom3'),
        inspect('loom5'),
        inspect('loom2'),
        pick('tableB'),
        put('tableA'),
        idle('watch'),
      ],
    ],
    ['WVG', 'F2-2', [inspect('tcl', 1.1), rest('rest1'), inspect('tcl', 0.5), idle('rest1', 0.3)]],
    [
      'DYE',
      'F2-1',
      [
        inspect('dye1'),
        inspect('dye1e', 1.1),
        idle('watch'),
        inspect('dye2'),
        pick('tableA'),
        put('tableB'),
        inspect('dry1'),
        rest('rest1'),
        pick('tableB'),
        put('tableA'),
        inspect('dye2e'),
      ],
    ],
    [
      'WH2',
      'F2-1',
      [inspect('rack', 1.1), inspect('dry2'), inspect('rack2'), idle('tableC', 0.3), inspect('rack')],
    ],
    [
      'COL1',
      'F3-1',
      [
        inspect('cfm1'),
        inspect('cch', 1.1),
        pick('tableA'),
        put('tableB'),
        inspect('fin'),
        rest('rest1'),
        pick('tableB'),
        put('tableA'),
        inspect('cin'),
        idle('watch'),
      ],
    ],
    [
      'MET',
      'F3-1',
      [
        inspect('mel2'),
        pick('tableM'),
        put('tableN'),
        inspect('mch', 1.1),
        pick('tableN'),
        put('tableM'),
        rest('rest2'),
        inspect('mel1'),
      ],
    ],
    ['PCK', 'F3-1', [pack('pack', 1.4), inspect('pck1'), pack('pack', 1.2), inspect('lbl'), inspect('pck2')]],
    [
      'WH3',
      'F3-1',
      [
        inspect('rack', 1.1),
        pick('tableE'),
        put('tableF'),
        inspect('rack2'),
        idle('wait', 0.3),
        pick('tableF'),
        put('tableE'),
      ],
    ],
    [
      'WH3',
      YARD,
      [
        inspect('dock', 1.1),
        pick('dockT'),
        put('dockU'),
        idle('dock'),
        pick('dockU'),
        put('dockT'),
        rest('dockR'),
      ],
    ],
    [
      'COL2',
      'F3-2',
      [
        inspect('cfm3'),
        pick('tableB'),
        put('tableA'),
        inspect('cin', 1.1),
        idle('watch', 0.3),
        rest('rest1'),
        inspect('cch'),
        pick('tableA'),
        put('tableB'),
      ],
    ],
    [
      'VIS',
      'F3-2',
      [
        inspect('vmd1'),
        inspect('pel'),
        pick('tableC'),
        put('tableD'),
        inspect('vch', 1.1),
        inspect('vche'),
        pick('tableD'),
        put('tableC'),
        inspect('vmd1e'),
        rest('rest2'),
      ],
    ],
  ] as const
).map(([departmentId, floorId, round], i) => ({
  id: `W-${String(i + 1).padStart(2, '0')}`,
  departmentId,
  floorId,
  round: [...round],
}));
export const personById: ReadonlyMap<string, PersonDef> = new Map(PEOPLE.map((p) => [p.id, p]));

/** Box each person carries about, and where it is before their first round: on the table they first take it from. */
export const boxStart = (p: PersonDef): string | null => p.round.find((t) => t.do === 'PICK')?.spot ?? null;

// ------------------------------------------------------------------ what stands there

/** Shelves with spare parts, stacks of empty pallets and gas bottles, out of everybody's way. */
export interface Store {
  kind: 'shelf' | 'pallets' | 'bottles';
  x: number;
  z: number;
}
const stores = (z: number, list: readonly (readonly [Store['kind'], number])[]): Store[] =>
  list.map(([kind, x]) => ({ kind, x, z }));
export const STORES: Readonly<Record<string, readonly Store[]>> = {
  'F1-1': stores(-17.7, [
    ['shelf', -20.4],
    ['bottles', -16.2],
    ['shelf', -5.2],
    ['pallets', 4.4],
  ]),
  'F2-2': stores(-17.7, [
    ['shelf', -18],
    ['shelf', -5.4],
    ['pallets', 4.2],
  ]),
  'F2-1': stores(-17.75, [
    ['bottles', -15.4],
    ['shelf', -8.4],
    ['shelf', 1.6],
  ]),
  'F3-1': stores(-18.4, [['shelf', -26]]),
  'F3-2': stores(-18.6, [
    ['shelf', -18.6],
    ['pallets', -10.8],
    ['shelf', 5],
    ['bottles', 20.8],
  ]),
};
const STORE_SIZE = { shelf: [1.2, 0.35], pallets: [0.62, 0.52], bottles: [0.7, 0.3] } as const;
export const storesOn = (floorId: string): Obstacle[] =>
  (STORES[floorId] ?? []).map(({ kind, x, z }) => {
    const [hx, hz] = STORE_SIZE[kind];
    return { name: 'Storage', rect: { x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz } };
  });

export interface Furniture {
  kind: NonNullable<Spot2['has']>;
  floorId: string;
  spot: string;
  /** Middle, and the direction from it to where people stand. */
  x: number;
  z: number;
  heading: number;
}
/** Distance between somebody who packs and the middle of their table. */
export const PACKING_AHEAD = REACH + 0.03;
const AHEAD = { table: REACH, packing: PACKING_AHEAD, bench: -BENCH.behind } as const;
export const headingOf = (s: Spot2): number => HEADING[s.face];

export const FURNITURE: readonly Furniture[] = Object.entries(WALKS).flatMap(([floorId, w]) =>
  Object.entries(w.spots).flatMap(([spot, s]): Furniture[] => {
    if (!s.has) return [];
    const h = headingOf(s);
    const d = AHEAD[s.has];
    return [
      {
        kind: s.has,
        floorId,
        spot,
        x: s.at[0] + Math.cos(h) * d,
        z: s.at[1] + Math.sin(h) * d,
        heading: s.has === 'bench' ? h : h + Math.PI,
      },
    ];
  }),
);

const SIZES = { table: TABLE, packing: { width: 1.3, depth: 0.56 }, bench: BENCH } as const;
export const furnitureSize = (k: Furniture['kind']): { width: number; depth: number } => SIZES[k];
const rectOf = (f: Furniture): Rect => {
  const { width, depth } = SIZES[f.kind];
  const alongX = Math.abs(Math.sin(f.heading)) > 0.5;
  const [hx, hz] = alongX ? [width / 2, depth / 2] : [depth / 2, width / 2];
  return { x0: f.x - hx, x1: f.x + hx, z0: f.z - hz, z1: f.z + hz };
};
/** The tables and benches of a floor, as solid things. */
export const furnitureOn = (floorId: string): Obstacle[] =>
  FURNITURE.filter((f) => f.floorId === floorId).map((f) => ({
    name: f.kind === 'bench' ? 'Bench' : 'Table',
    rect: rectOf(f),
  }));

const inRect = (r: Rect, x: number, z: number) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
/** Whether a place on a floor is on a crossing, `m` metres around it included. */
export const onCrossing = (floorId: string, x: number, z: number, m = 0): boolean =>
  (WALKS[floorId]?.crossings ?? []).some((r) =>
    inRect({ x0: r.x0 - m, x1: r.x1 + m, z0: r.z0 - m, z1: r.z1 + m }, x, z),
  );

/** Where walkways enter and leave the crossings of a floor: across the way people go. */
export function crossingKerbs(
  floorId: string,
): { x: number; z: number; alongX: boolean; half: number; crossing: number }[] {
  const w = WALKS[floorId];
  if (!w) return [];
  const lines = [
    ...w.paths.map((path) => ({ path, half: WALKWAY / 2 })),
    ...(w.narrow ?? []).map((path) => ({ path, half: NARROW / 2 })),
  ];
  return lines.flatMap(({ path, half }) =>
    path.slice(1).flatMap((b, i) => {
      const a = path[i]!;
      const alongX = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
      const [lo, hi] = alongX
        ? [Math.min(a[0], b[0]), Math.max(a[0], b[0])]
        : [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
      const across = alongX ? a[1] : a[0];
      return w.crossings.flatMap((r, crossing) => {
        const [from, to, s0, s1] = alongX ? [r.x0, r.x1, r.z0, r.z1] : [r.z0, r.z1, r.x0, r.x1];
        if (across < s0 || across > s1) return [];
        return [from, to]
          .filter((v) => v > lo && v < hi)
          .map((v) => (alongX ? { x: v, z: across } : { x: across, z: v }))
          .map((p) => ({ ...p, alongX, half, crossing }));
      });
    }),
  );
}

/** White stripes of the crossings of a floor: across the way people go, where they go. */
export function crossingStripes(floorId: string): Rect[] {
  const w = WALKS[floorId];
  if (!w) return [];
  const runs: Rect[][] = [];
  const lines = [
    ...w.paths.map((path) => ({ path, h: WALKWAY / 2 })),
    ...(w.narrow ?? []).map((path) => ({ path, h: NARROW / 2 })),
  ];
  for (const { path, h } of lines)
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1]!, path[i]!];
      const len = far(a, b);
      const alongX = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
      const run: Rect[] = [];
      for (let s = 0.2; s < len; s += 0.7) {
        const [x, z] = [a[0] + ((b[0] - a[0]) * s) / len, a[1] + ((b[1] - a[1]) * s) / len];
        if (!onCrossing(floorId, x, z, -0.15)) continue;
        const [hx, hz] = alongX ? [0.19, h + 0.1] : [h + 0.1, 0.19];
        run.push({ x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz });
      }
      runs.push(run);
    }
  // Where a path turns on a crossing, the way across it is marked first and the other goes round it.
  const out: Rect[] = [];
  const touch = (p: Rect, q: Rect) => p.x0 < q.x1 && q.x0 < p.x1 && p.z0 < q.z1 && q.z0 < p.z1;
  for (const run of runs.sort((p, q) => q.length - p.length))
    out.push(...run.filter((r) => !out.some((o) => touch(r, o))));
  return out;
}

/** Floor that vehicles keep off: walkways, but for the crossings, and wherever people stand. */
export function walkAreas(floorId: string): Obstacle[] {
  const w = WALKS[floorId];
  if (!w) return [];
  const out: Obstacle[] = [];
  for (const { path, h } of [
    ...w.paths.map((path) => ({ path, h: WALKWAY / 2 })),
    ...(w.narrow ?? []).map((path) => ({ path, h: NARROW / 2 })),
  ])
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1]!, path[i]!];
      const r: Rect = {
        x0: Math.min(a[0], b[0]) - h,
        x1: Math.max(a[0], b[0]) + h,
        z0: Math.min(a[1], b[1]) - h,
        z1: Math.max(a[1], b[1]) + h,
      };
      // Cut where vehicles cross it.
      const alongX = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
      const [lo, hi] = alongX ? (['x0', 'x1'] as const) : (['z0', 'z1'] as const);
      let parts = [r];
      for (const c of w.crossings)
        parts = parts.flatMap((p) => {
          if (c.x0 >= p.x1 || c.x1 <= p.x0 || c.z0 >= p.z1 || c.z1 <= p.z0) return [p];
          return [
            { ...p, [hi]: c[lo] },
            { ...p, [lo]: c[hi] },
          ].filter((q) => q[hi] - q[lo] > 0.2);
        });
      out.push(...parts.map((rect) => ({ name: 'Walkway', rect })));
    }
  for (const s of Object.values(w.spots))
    out.push({
      name: 'Walkway',
      rect: { x0: s.at[0] - 0.35, x1: s.at[0] + 0.35, z0: s.at[1] - 0.35, z1: s.at[1] + 0.35 },
    });
  return [...out, ...furnitureOn(floorId), ...storesOn(floorId)];
}

reserveFloor(walkAreas);

// ------------------------------------------------------------------ ways

interface Net {
  nodes: Point2[];
  edges: { to: number; len: number; wide: boolean }[][];
  spot: Record<string, number>;
}
const nets = new Map<string, Net>();
const far = (a: Point2, b: Point2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The point of a stretch that is closest to a place. */
function closest(a: Point2, b: Point2, p: Point2): Point2 {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const k = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz)));
  return [a[0] + dx * k, a[1] + dz * k];
}

/** The walkways of a floor as a graph. Spots are connected to the closest walkway, straight. */
function netOf(floorId: string): Net {
  const known = nets.get(floorId);
  if (known) return known;
  const w = WALKS[floorId]!;
  const net: Net = { nodes: [], edges: [], spot: {} };
  const node = (p: Point2) => {
    const i = net.nodes.findIndex((q) => far(p, q) < 0.02);
    if (i >= 0) return i;
    net.edges.push([]);
    return net.nodes.push(p) - 1;
  };
  const cut = (wide: boolean) => (p: Point2[]) =>
    p.slice(1).map((b, i): [Point2, Point2, boolean] => [p[i]!, b, wide]);
  const stretches = [...w.paths.flatMap(cut(true)), ...(w.narrow ?? []).flatMap(cut(false))];
  const feet = Object.entries(w.spots).map(([id, s]) => {
    const all = stretches.map(([a, b]) => closest(a, b, s.at));
    return { id, at: s.at, foot: all.reduce((p, q) => (far(q, s.at) < far(p, s.at) - 1e-9 ? q : p)) };
  });
  const link = (a: number, b: number, wide: boolean) => {
    if (a === b || net.edges[a]!.some((e) => e.to === b)) return;
    const len = far(net.nodes[a]!, net.nodes[b]!);
    net.edges[a]!.push({ to: b, len, wide });
    net.edges[b]!.push({ to: a, len, wide });
  };
  const points = [...stretches.flatMap(([a, b]) => [a, b]), ...feet.map((f) => f.foot)];
  for (const [a, b, wide] of stretches) {
    const on = points.filter((p) => far(p, closest(a, b, p)) < 0.02).sort((p, q) => far(a, p) - far(a, q));
    for (let i = 1; i < on.length; i++) link(node(on[i - 1]!), node(on[i]!), wide);
  }
  for (const f of feet) {
    net.spot[f.id] = node(f.at);
    link(net.spot[f.id]!, node(f.foot), false);
  }
  nets.set(floorId, net);
  return net;
}

const ways = new Map<string, Point3[]>();
/** The way from one spot to another of the same floor, in scene coordinates: along walkways, on their right side. */
export function walkRoute(floorId: string, from: string, to: string): Point3[] {
  const key = `${floorId}|${from}|${to}`;
  let way = ways.get(key);
  if (!way) ways.set(key, (way = round(keepRight(shortest(floorId, from, to)), floorId)));
  return way;
}

interface Leg {
  p: Point2;
  /** Whether the stretch that ends here is on a walkway with room for two. */
  wide: boolean;
}
function shortest(floorId: string, from: string, to: string): Leg[] {
  const net = netOf(floorId);
  const [a, b] = [net.spot[from], net.spot[to]];
  if (a === undefined || b === undefined) throw new Error(`No spot ${from} or ${to} on ${floorId}`);
  const dist = net.nodes.map(() => Infinity);
  const back = net.nodes.map((): { from: number; wide: boolean } | null => null);
  const open = new Set(net.nodes.keys());
  dist[a] = 0;
  while (open.size > 0) {
    let i = -1;
    for (const k of open) if (i < 0 || dist[k]! < dist[i]!) i = k;
    open.delete(i);
    if (i === b || dist[i] === Infinity) break;
    for (const e of net.edges[i]!)
      if (dist[i]! + e.len < dist[e.to]!) {
        dist[e.to] = dist[i]! + e.len;
        back[e.to] = { from: i, wide: e.wide };
      }
  }
  if (dist[b] === Infinity) throw new Error(`No way from ${from} to ${to} on ${floorId}`);
  const out: Leg[] = [];
  for (let i = b; ; i = back[i]!.from) {
    out.unshift({ p: net.nodes[i]!, wide: back[i]?.wide ?? false });
    if (i === a) return out;
  }
}

/** Moves the stretches on walkways with room for two to their right. */
function keepRight(legs: readonly Leg[]): Point2[] {
  const list = legs.slice(1).map((l, i) => {
    const [a, b] = [legs[i]!.p, l.p];
    const len = far(a, b);
    const [ux, uz] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    // Not where somebody only steps from one spot to the next.
    const off = l.wide && len > 0.8 ? KEEP_RIGHT : 0;
    return { a, b, ux, uz, off };
  });
  // Straight on in one go, so that there is no step aside in between.
  const runs: typeof list = [];
  for (const s of list) {
    const last = runs.at(-1);
    if (last && last.ux * s.ux + last.uz * s.uz > 0.999) {
      last.b = s.b;
      last.off = Math.max(last.off, s.off);
    } else runs.push({ ...s });
  }
  if (runs.length === 0) return [legs[0]!.p];
  const moved = (s: (typeof runs)[number], p: Point2): Point2 => [p[0] - s.uz * s.off, p[1] + s.ux * s.off];
  const out: Point2[] = [legs[0]!.p];
  const first = runs[0]!;
  if (first.off > 0) out.push(moved(first, [first.a[0] + first.ux * 0.5, first.a[1] + first.uz * 0.5]));
  for (let i = 1; i < runs.length; i++) {
    const [s, t] = [runs[i - 1]!, runs[i]!];
    const [p, q] = [moved(s, s.b), moved(t, t.a)];
    const det = s.ux * t.uz - s.uz * t.ux;
    if (Math.abs(det) < 0.2) out.push(p, q);
    else {
      const k = ((q[0] - p[0]) * t.uz - (q[1] - p[1]) * t.ux) / det;
      out.push([p[0] + s.ux * k, p[1] + s.uz * k]);
    }
  }
  const end = runs.at(-1)!;
  if (end.off > 0) out.push(moved(end, [end.b[0] - end.ux * 0.5, end.b[1] - end.uz * 0.5]));
  out.push(legs.at(-1)!.p);
  return out.filter((p, i) => i === 0 || far(p, out[i - 1]!) > 0.02);
}

/** Cuts the corners a little, as people do. */
function round(path: readonly Point2[], floorId: string): Point3[] {
  const out: Point2[] = [path[0]!];
  for (let i = 1; i + 1 < path.length; i++) {
    const [a, p, b] = [path[i - 1]!, path[i]!, path[i + 1]!];
    const r = Math.min(0.45, far(a, p) / 2, far(p, b) / 2);
    const [ka, kb] = [r / far(a, p), r / far(p, b)];
    const s: Point2 = [p[0] + (a[0] - p[0]) * ka, p[1] + (a[1] - p[1]) * ka];
    const e: Point2 = [p[0] + (b[0] - p[0]) * kb, p[1] + (b[1] - p[1]) * kb];
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const [u, v, w] = [(1 - t) ** 2, 2 * t * (1 - t), t * t];
      out.push([u * s[0] + v * p[0] + w * e[0], u * s[1] + v * p[1] + w * e[1]]);
    }
  }
  if (path.length > 1) out.push(path.at(-1)!);
  return out
    .filter((p, i) => i === 0 || i === out.length - 1 || far(p, out[i - 1]!) > 0.01)
    .map(([x, z]) => toWorld({ floorId, x, z }));
}

/** Where a spot is in the scene. */
export function spotAt(floorId: string, spot: string): { at: Point3; heading: number } {
  const s = WALKS[floorId]?.spots[spot];
  if (!s) throw new Error(`No spot ${spot} on ${floorId}`);
  return { at: toWorld({ floorId, x: s.at[0], z: s.at[1] }), heading: headingOf(s) };
}
export const walkLength = (floorId: string, from: string, to: string): number =>
  from === to ? 0 : lengthOf(walkRoute(floorId, from, to));
export const furnitureAt = (floorId: string, spot: string): Furniture | undefined =>
  FURNITURE.find((f) => f.floorId === floorId && f.spot === spot);
/** Scene coordinates of the origin of a floor. */
export const floorOrigin = (floorId: string): Point3 => {
  if (floorId === YARD) return [0, 0, 0];
  const b = buildingById.get(floorId.slice(0, 2) as 'F1')!;
  return [b.position[0], toWorld({ floorId, x: 0, z: 0 })[1], b.position[1]];
};

// ------------------------------------------------------------------ what somebody is doing

/**
 * Where the box somebody carries about is when a step begins: on the table of a spot, or null when it is in their hands.
 * Left out by those who have none.
 */
interface Boxed {
  box?: string | null;
}
/** A part of the timetable of a person. One begins when the one before ends. */
export type PersonStep = Boxed &
  (
    | Extract<MotionStep, { kind: 'drive' | 'turn' }>
    | { kind: 'rest'; at: Point3; heading: number; t0: number; t1: number; do: Doing; spot: string }
  );

export interface PersonLive {
  id: string;
  departmentId: string;
  floorId: string;
  /** What is done in the time of the message, and what comes right after it. */
  steps: PersonStep[];
  activity: Activity;
  note: string | null;
  position: Point3;
  heading: number;
}

/** What the way somebody moves depends on: they turn on the spot, and take a moment to get going. */
export const PERSON_BODY: MotionBody = { axle: 0.12, ramp: 0.02 };

const ACTIVITY: Record<Doing, Activity> = {
  INSPECT: 'MACHINE_INSPECTION',
  PICK: 'MATERIAL_HANDLING',
  PLACE: 'MATERIAL_HANDLING',
  PACK: 'PACKING_ASSISTANCE',
  IDLE: 'IDLE',
  REST: 'REST',
};
export const ACTIVITY_NAME: Record<Activity, string> = {
  WALKING: 'Walking',
  MACHINE_INSPECTION: 'Inspecting a machine',
  MATERIAL_HANDLING: 'Carrying material',
  PACKING_ASSISTANCE: 'Packing',
  IDLE: 'Standing by',
  REST: 'Taking a break',
};
/** The step that applies at a time: the last one that has begun, or else the first. */
export function personStepAt(steps: readonly PersonStep[], t: number): PersonStep | null {
  let found: PersonStep | null = steps[0] ?? null;
  for (const s of steps) if (s.t0 <= t + 1e-9) found = s;
  return found;
}
export function activityAt(step: PersonStep, t: number): { activity: Activity; note: string | null } {
  if (step.kind === 'rest') return { activity: ACTIVITY[step.do], note: null };
  const activity = step.box === null ? 'MATERIAL_HANDLING' : 'WALKING';
  const d = PERSON_BODY.ramp;
  const still =
    step.kind === 'drive' &&
    t > step.t0 + d &&
    t < step.t1 - d &&
    distanceAt(step.knots, t + d) - distanceAt(step.knots, t - d) < 1e-3;
  return { activity, note: still ? 'Waiting to cross' : null };
}

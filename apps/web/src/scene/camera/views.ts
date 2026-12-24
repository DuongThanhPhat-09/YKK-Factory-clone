import {
  buildingById,
  type BuildingId,
  departmentById,
  footprintRect,
  machineById,
  type MachinePlacement,
  MACHINES,
  PROFILES,
} from '@twin/shared';

/** Camera position, then the point it looks at. */
export type View = [number, number, number, number, number, number];
export type Placements = Record<string, MachinePlacement>;

interface Obstacle {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  h: number;
}

const levelOf = (floorId: string) => Number(floorId.slice(-1));
/** Height of a floor's finished surface in the scene. */
export const floorY = (buildingId: BuildingId, floorId: string) =>
  (levelOf(floorId) - 1) * buildingById.get(buildingId)!.floorHeight + 0.25;

/** Share of the straight line from `from` to `to` that passes through an obstacle. */
export function blocked(
  from: readonly [number, number, number],
  to: readonly [number, number, number],
  o: Obstacle,
): number {
  const N = 24;
  let hits = 0;
  // The last stretch belongs to the machine being looked at.
  for (let i = 0; i < N; i++) {
    const t = (i / N) * 0.9;
    const x = from[0] + (to[0] - from[0]) * t;
    const y = from[1] + (to[1] - from[1]) * t;
    const z = from[2] + (to[2] - from[2]) * t;
    if (y < o.h && x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1) hits++;
  }
  return hits / N;
}

/** Approach directions, preferred first: angle from the machine's front, then elevation. */
const APPROACHES = [0.55, -0.55, 0.2, -0.2, 0.95, -0.95, 1.35, -1.35].flatMap((a) =>
  [0.5, 0.66, 0.85].map((e) => [a, e] as const),
);

/** View of one machine from a side where its neighbours do not stand in the way. Coordinates are local to the floor. */
export function machineView(id: string, placements: Placements, closeUp = false): View {
  const m = machineById.get(id)!;
  const p = placements[id] ?? { machineId: id, x: m.x, z: m.z, rotation: m.rotation };
  const profile = PROFILES[m.type];
  const [w, d] = profile.footprint;
  const h = profile.height;
  const asrs = m.type === 'asrs';
  const r = (asrs ? 25 : Math.max(7, Math.hypot(w, d) * 1.18 + h * 0.55)) * (closeUp ? 0.62 : 1);
  const target = [p.x, h * (asrs ? 0.3 : 0.42), p.z] as const;

  const others: Obstacle[] = MACHINES.filter((x) => x.floorId === m.floorId && x.id !== id).map((x) => {
    const q = placements[x.id] ?? { machineId: x.id, x: x.x, z: x.z, rotation: x.rotation };
    return { ...footprintRect(q), h: PROFILES[x.type].height + 0.4 };
  });

  let best: { cost: number; pos: [number, number, number] } | null = null;
  // Machines turned by 180 degrees still face the viewer best from the open side of the building.
  const front = (-p.rotation * Math.PI) / 180;
  APPROACHES.forEach(([a, e], i) => {
    const az = front + a;
    const pos: [number, number, number] = [
      target[0] + Math.sin(az) * Math.cos(e) * r,
      target[1] + Math.sin(e) * r,
      target[2] + Math.cos(az) * Math.cos(e) * r,
    ];
    let cost = i * 0.012;
    for (const o of others) {
      // Standing inside a neighbour is worse than looking past one.
      const inO = pos[0] > o.x0 - 0.6 && pos[0] < o.x1 + 0.6 && pos[2] > o.z0 - 0.6 && pos[2] < o.z1 + 0.6;
      if (inO && pos[1] < o.h + 0.8) cost += 5;
      cost += blocked(pos, target, o) * 4;
      for (const s of [-0.4, 0.4])
        cost += blocked(pos, [target[0] + s * w, target[1], target[2] + s * 0.4 * d], o) * 1.5;
    }
    if (!best || cost < best.cost) best = { cost, pos };
  });
  return [...best!.pos, ...target];
}

/** Where material goes in, is worked on and comes out, in the machine's own frame. */
export interface PortsView {
  input: { at: readonly number[]; dir: readonly number[]; back?: boolean };
  process: readonly number[];
  under?: boolean;
  output: { at: readonly number[]; dir: readonly number[]; back?: boolean };
}
export type MachinePartView = 'overview' | 'input' | 'process' | 'output';

/**
 * Close view of one part of a machine: from the operator's side (+z of the machine) and above, and for the
 * input and output a step back along the flow, so that the material is seen arriving or leaving. Floor coordinates.
 */
export function partView(
  id: string,
  part: Exclude<MachinePartView, 'overview'>,
  ports: PortsView,
  placements: Placements,
): View {
  const m = machineById.get(id)!;
  const p = placements[id] ?? { machineId: id, x: m.x, z: m.z, rotation: m.rotation };
  const r = (-p.rotation * Math.PI) / 180;
  const toFloor = (l: readonly number[]): [number, number, number] => [
    p.x + l[0]! * Math.cos(r) + l[2]! * Math.sin(r),
    l[1]!,
    p.z - l[0]! * Math.sin(r) + l[2]! * Math.cos(r),
  ];
  const at = part === 'process' ? ports.process : ports[part].at;
  const dir = part === 'process' ? [0, 0, 0] : ports[part].dir;
  // Upstream of an input, downstream of an output.
  const along = part === 'input' ? -1.2 : part === 'output' ? 1.2 : 0;
  const n = Math.hypot(dir[0]!, dir[2]!) || 1;
  const back = part !== 'process' && ports[part].back;
  // Work done under a press is seen from lower down, below the ram.
  const steep = part === 'process' && !ports.under;
  const eye = [
    at[0]! + (dir[0]! / n) * along + 0.35,
    // looking down over the goods that stand in front of the machine, steepest where the work is done
    steep ? Math.max(at[1]! + 1.75, 2.85) : Math.max(at[1]! + (part === 'process' ? 0.75 : 1.3), 2),
    back ? at[2]! - 2.2 : at[2]! + (dir[2]! / n) * along + (steep ? 1.75 : 2.2),
  ];
  return [...toFloor(eye), ...toFloor(at)];
}

export interface ViewState {
  machineId: string | null;
  machinePart?: MachinePartView;
  focusId: string | null;
  entered: BuildingId | null;
  floorId: string | null;
  departmentId: string | null;
  preset: string;
  closeUp: boolean;
}

/** The whole site on a picture taller than wide, such as a phone's: along the row of buildings instead of across it. */
export const TALL_OVERVIEW: View = [-250, 235, 60, -2, 0, 4];
/** Width by height below which a picture counts as tall. */
export const TALL = 0.8;
/** Whether nothing but the whole site is looked at. */
export const isOverview = (s: ViewState): boolean =>
  !s.machineId && !s.focusId && !s.entered && s.preset === 'overview';

/** Camera pose for the current selection, in scene coordinates. `null` leaves the camera alone. */
export function viewFor(
  s: ViewState,
  placements: Placements,
  portsOf: (id: string) => PortsView | null = () => null,
): View | null {
  const id = s.machineId ?? s.focusId;
  if (id) {
    const m = machineById.get(id)!;
    const [bx, bz] = buildingById.get(m.buildingId)!.position;
    const y = floorY(m.buildingId, m.floorId);
    const part = s.machineId && s.machinePart && s.machinePart !== 'overview' ? s.machinePart : null;
    const ports = part ? portsOf(id) : null;
    const v = part && ports ? partView(id, part, ports, placements) : machineView(id, placements, s.closeUp);
    return [v[0] + bx, v[1] + y, v[2] + bz, v[3] + bx, v[4] + y, v[5] + bz];
  }
  if (s.entered) {
    const b = buildingById.get(s.entered)!;
    const floor = b.floors.find((f) => f.id === s.floorId) ?? b.floors[0]!;
    const y = floorY(b.id, floor.id);
    const [bx, bz] = b.position;
    if (s.departmentId) {
      const { zone } = departmentById.get(s.departmentId)!;
      const cx = bx + (zone.x0 + zone.x1) / 2;
      const cz = bz + (zone.z0 + zone.z1) / 2;
      const r = Math.max(zone.x1 - zone.x0, (zone.z1 - zone.z0) * 1.1) * 0.68 + 5;
      return [cx + r * 0.28, y + r * 0.68, cz + r * 0.86, cx, y, cz];
    }
    const r = Math.max(b.width, b.depth * 1.4);
    return [bx + r * 0.16, y + r * 0.6, bz + r * 0.72, bx, y, bz - 1];
  }
  switch (s.preset) {
    case 'iso':
      return [150, 130, 150, 2, 0, 6];
    case 'top':
      return [2, 250, 6.1, 2, 0, 6];
    case 'F1':
    case 'F2':
    case 'F3': {
      const b = buildingById.get(s.preset)!;
      return [b.position[0] - 34, 34, b.position[1] + 66, b.position[0], 6, b.position[1]];
    }
    case 'free':
      return null;
    default:
      return [-46, 98, 158, 2, 0, 8];
  }
}

/**
 * Near clipping plane for a camera this far from what it looks at. Close to a machine or a worker it comes in, so that
 * nothing in front of the camera is cut away; further out it goes back, which keeps far surfaces from flickering.
 */
export const nearFor = (distance: number) => Math.min(0.5, Math.max(0.08, distance * 0.035));

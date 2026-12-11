import {
  buildingById,
  clearanceFor,
  doorClearance,
  DOOR_FAULT_IDS,
  DOOR_FAULTS,
  DOOR_HEIGHT,
  DOOR_HOLE_HALF,
  DOOR_JAMB,
  DOOR_LEAF_PLANE,
  DOOR_ROTATION,
  DOOR_WIDTH,
  doorToScene,
  doorTravel,
  DOORS,
  DOORWAY_R,
  FLOOR_Y,
  OUTWARD,
  SLIDE_LEAF,
  VEHICLE_TYPE_IDS,
  clears,
} from '@twin/shared';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  drumAt,
  drumReach,
  FACE,
  rollingHousing,
  rollingSlat,
  sectionalPoses,
  SECTIONS,
  SLAT,
  slatsOf,
  slidingLeafAt,
  trackAt,
} from '../src/scene/building/doorMotion';
import { STOREY_BASE, storeyFaces, storeyShell, wallGeometry } from '../src/scene/building/walls';

const OPENINGS = [0, 0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9, 1];
const H = DOOR_HEIGHT;

describe('door frame', () => {
  it('turns the frame of each door so that +x leads out of its building and +z runs along the wall', () => {
    for (const d of DOORS) {
      const m = new THREE.Matrix4().makeRotationY(DOOR_ROTATION[d.side]);
      const x = new THREE.Vector3(1, 0, 0).applyMatrix4(m);
      expect([x.x, x.z].map((v) => Math.round(v * 1e9) / 1e9 + 0)).toEqual([...OUTWARD[d.side]]);
      const z = new THREE.Vector3(0, 0, 1).applyMatrix4(m);
      const along = doorToScene(d, 0, 0, 1);
      expect(z.x).toBeCloseTo(along[0] - d.x, 9);
      expect(z.z).toBeCloseTo(along[2] - d.z, 9);
      // Out of the building: further from its middle than the doorway is.
      const b = buildingById.get(d.buildingId)!;
      const [ox, , oz] = doorToScene(d, 1, 0, 0);
      const far = (x: number, z: number) => Math.hypot(x - b.position[0], z - b.position[1]);
      expect(far(ox, oz)).toBeGreaterThan(far(d.x, d.z));
      expect(doorToScene(d, 0, 0, 0)).toEqual([d.x, FLOOR_Y, d.z]);
    }
  });

  it('runs the leaves inside the doorway that traffic reserves', () => {
    expect(Math.abs(DOOR_LEAF_PLANE) + 0.06 / 2).toBeLessThan(DOORWAY_R);
    expect(FACE).toBe(DOOR_LEAF_PLANE);
  });
});

describe('door walls', () => {
  it('cut a hole in the storey wall exactly where each door is, wider than its frame', () => {
    for (const d of DOORS) {
      const b = buildingById.get(d.buildingId)!;
      const faces = storeyFaces(b, 1);
      // The face on the door's side: its geometry has a gap in its foot where the door is.
      const hit = faces.slice(0, 4).filter(({ geometry, position, rotation }) => {
        const m = new THREE.Matrix4()
          .makeRotationY(rotation[1])
          .setPosition(position[0] + b.position[0], 0, position[2] + b.position[1]);
        const inv = m.clone().invert();
        const local = new THREE.Vector3(d.x, 0, d.z).applyMatrix4(inv);
        if (Math.abs(local.z) > 1e-6) return false;
        // No triangle of the wall covers any point of the doorway.
        const pos = geometry.attributes['position']!;
        const idx = geometry.index!;
        const tri = (k: number) => new THREE.Vector3(pos.getX(idx.getX(k)), pos.getY(idx.getX(k)), 0);
        const top = H + FLOOR_Y - STOREY_BASE;
        for (let sx = -1; sx <= 1; sx += 0.1)
          for (let sy = 0.02; sy < 0.98; sy += 0.08) {
            const p = new THREE.Vector3(local.x + sx * DOOR_JAMB * 0.99, sy * top, 0);
            for (let k = 0; k < idx.count; k += 3)
              expect(
                new THREE.Triangle(tri(k), tri(k + 1), tri(k + 2)).containsPoint(p),
                `${d.id} ${sx} ${sy}`,
              ).toBe(false);
          }
        return true;
      });
      expect(hit, d.id).toHaveLength(1);
    }
    // And not on the floors above.
    const upper = storeyFaces(buildingById.get('F2')!, 2)[0]!.geometry;
    expect(area(upper)).toBeCloseTo(buildingById.get('F2')!.width * buildingById.get('F2')!.floorHeight, 6);
  });

  it('are drawn as one geometry per storey, with the same surface as its faces', () => {
    for (const b of ['F1', 'F2', 'F3'] as const) {
      const def = buildingById.get(b)!;
      const one = storeyShell(def, 1);
      const sum = storeyFaces(def, 1).reduce((n, f) => n + area(f.geometry), 0);
      expect(area(one)).toBeCloseTo(sum, 3);
      expect(one.attributes['uv']).toBeDefined();
    }
  });

  it('take away exactly the area of the hole', () => {
    const full = area(wallGeometry(20, 6, [], 4));
    const cut = area(wallGeometry(20, 6, [{ at: 3, half: DOOR_HOLE_HALF, top: 3.56 }], 4));
    expect(full).toBeCloseTo(120, 6);
    expect(full - cut).toBeCloseTo(2 * DOOR_HOLE_HALF * 3.56, 4);
  });
});

function area(g: THREE.BufferGeometry): number {
  const p = g.attributes['position']!;
  const idx = g.index;
  const n = idx ? idx.count : p.count;
  const at = (i: number) => new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i));
  let sum = 0;
  for (let i = 0; i < n; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => at(idx ? idx.getX(i + k) : i + k));
    sum += new THREE.Triangle(a, b, c).getArea();
  }
  return sum;
}

describe('door leaves', () => {
  it('sliding: two leaves that part from an overlap in the middle and leave the opening clear, at constant size', () => {
    for (const side of [-1, 1] as const) {
      const shut = slidingLeafAt(side, 0);
      // Closed, each leaf covers its half and a little of the other.
      expect(Math.abs(shut) - SLIDE_LEAF / 2).toBeLessThan(0);
      expect(Math.abs(shut) + SLIDE_LEAF / 2).toBeGreaterThan(DOOR_WIDTH / 2);
      let was = Math.abs(shut);
      for (const t of OPENINGS.slice(1)) {
        const now = Math.abs(slidingLeafAt(side, t));
        expect(now).toBeGreaterThan(was);
        was = now;
      }
      // Open, the inner edge is past the side of the opening.
      expect(Math.abs(slidingLeafAt(side, 1)) - SLIDE_LEAF / 2).toBeGreaterThanOrEqual(DOOR_WIDTH / 2);
    }
  });

  it('rolling: slats keep their size, run up the guides and wind onto the drum inside the housing', () => {
    const n = slatsOf(H);
    expect(n * SLAT).toBeGreaterThanOrEqual(H);
    const [cx, cy] = drumAt(H);
    for (const t of OPENINGS) {
      const poses = Array.from({ length: n }, (_, i) => rollingSlat(i, t, H));
      // The bottom slat is as high as the travel: the opening below it is clear.
      expect(poses[0]!.y).toBeCloseTo(t * H, 9);
      for (let i = 1; i < n; i++) {
        const [a, b] = [poses[i - 1]!, poses[i]!];
        // Next slats stay a slat apart, joined: the curtain neither stretches nor shrinks.
        expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThanOrEqual(SLAT + 1e-9);
        expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThan(SLAT * 0.85);
      }
      const box = rollingHousing(H);
      for (const p of poses) {
        // In the guides at the leaf plane, or wound inside the housing, which is inside the wall.
        if (p.tilt === 0) expect(p.x).toBeCloseTo(FACE, 9);
        else {
          expect(Math.hypot(p.x - cx, p.y - cy)).toBeLessThanOrEqual(drumReach(H));
          expect(Math.abs(p.x - box.x)).toBeLessThanOrEqual(box.size / 2);
          expect(Math.abs(p.y - box.y)).toBeLessThanOrEqual(box.size / 2);
        }
      }
      expect(box.x + box.size / 2).toBeLessThan(0);
    }
  });

  it('sectional: rigid sections stay hinged to each other on the track, up and round into the building', () => {
    const ph = H / SECTIONS;
    for (const t of OPENINGS) {
      const poses = sectionalPoses(t, H);
      expect(poses).toHaveLength(SECTIONS);
      for (let i = 0; i < SECTIONS; i++) {
        const a = poses[i]!;
        // Top hinge of a section, from its bottom hinge, its tilt and its height.
        const top = [a.x - Math.sin(a.tilt) * ph, a.y + Math.cos(a.tilt) * ph];
        if (i + 1 < SECTIONS) {
          const b = poses[i + 1]!;
          expect(Math.hypot(top[0]! - b.x, top[1]! - b.y)).toBeLessThan(1e-3);
        }
        // On the track or inside it, never out of the building.
        expect(a.x).toBeLessThanOrEqual(FACE + 1e-9);
        expect(a.tilt).toBeGreaterThanOrEqual(-1e-9);
        expect(a.tilt).toBeLessThanOrEqual(Math.PI / 2 + 1e-6);
      }
    }
    // Closed, all upright one over the other; open, the lowest is level up in the track.
    expect(sectionalPoses(0, H).every((p) => Math.abs(p.tilt) < 1e-9)).toBe(true);
    expect(sectionalPoses(1, H)[0]!.y).toBeGreaterThanOrEqual(H);
    expect(trackAt(0, H)).toEqual([FACE, 0]);
  });
});

describe('door clearance', () => {
  it('grows with the opening, from nothing closed to enough for every vehicle open', () => {
    for (const d of DOORS) {
      let was = { width: -1, height: -1 };
      for (let k = 0; k <= 100; k++) {
        const c = doorClearance(d, k / 100);
        expect(c.width).toBeGreaterThanOrEqual(was.width);
        expect(c.height).toBeGreaterThanOrEqual(was.height);
        was = c;
      }
      expect(Math.min(doorClearance(d, 0).width, doorClearance(d, 0).height)).toBe(0);
      for (const type of VEHICLE_TYPE_IDS) {
        expect(clears(d, 1, type), `${d.id} ${type}`).toBe(true);
        expect(clears(d, 0, type)).toBe(false);
      }
    }
  });

  it('is the opening the leaves are drawn at', () => {
    for (const d of DOORS)
      for (const open of OPENINGS) {
        const t = doorTravel(open);
        const c = doorClearance(d, open);
        if (d.kind === 'SLIDING') {
          const gap = 2 * (Math.abs(slidingLeafAt(1, t)) - SLIDE_LEAF / 2);
          expect(c.width).toBeLessThanOrEqual(Math.max(0, gap) + 1e-9);
          expect(c.height).toBe(d.height);
        } else if (d.kind === 'ROLLING') {
          expect(c.height).toBeCloseTo(rollingSlat(0, t, d.height).y, 9);
          expect(c.width).toBe(DOOR_WIDTH);
        } else {
          expect(c.height).toBeLessThanOrEqual(sectionalPoses(t, d.height)[0]!.y + 1e-9);
          expect(c.width).toBe(DOOR_WIDTH);
        }
      }
  });

  it('asks for room either side of a vehicle and above its load', () => {
    for (const type of VEHICLE_TYPE_IDS) {
      const c = clearanceFor(type);
      expect(c.width).toBeLessThan(DOOR_WIDTH);
      expect(c.height).toBeLessThan(DOOR_HEIGHT);
    }
  });
});

describe('door faults', () => {
  it('are of four kinds, and only a failed sensor leaves the door open', () => {
    expect(DOOR_FAULT_IDS).toEqual(['MOTOR_FAILURE', 'POWER_FAILURE', 'DOOR_JAMMED', 'SENSOR_FAILURE']);
    expect(DOOR_FAULT_IDS.filter((f) => DOOR_FAULTS[f].leaves === 'OPEN')).toEqual(['SENSOR_FAILURE']);
  });
});

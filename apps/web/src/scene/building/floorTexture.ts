import {
  crossingStripes,
  departmentsOnFloor,
  type FloorDef,
  MACHINES,
  type MachinePlacement,
  NARROW,
  obstaclesOn,
  PROFILES,
  RESTRICTED_AREAS,
  walkAreas,
  WALKS,
  WALKWAY,
} from '@twin/shared';
import { type Ground, seeded, speckles } from '../materials/noise';

/** Main aisle of each floor, kept free of machines by the layout rules. */
export const AISLE: Record<string, { z: number; x0: number; x1: number }> = {
  'F1-1': { z: 16.4, x0: -25, x1: 2 },
  'F2-1': { z: 14.6, x0: -15, x1: 10 },
  'F2-2': { z: 14.6, x0: -15, x1: 21 },
  'F3-1': { z: 11, x0: -27, x1: 16 },
  'F3-2': { z: 12, x0: -20, x1: 27 },
};

const FONT = '"Inter Variable", Arial, sans-serif';

type ToPixels = (n: number) => number;

/** Walkways for people, between yellow lines, and crossings in white stripes where vehicles drive across them. */
function paintWalks(c: Ground, floorId: string, px: ToPixels, pz: ToPixels, S: number): void {
  const w = WALKS[floorId];
  if (!w) return;
  const trace = (path: readonly (readonly [number, number])[]) => {
    c.beginPath();
    path.forEach(([x, z], i) => (i ? c.lineTo(px(x), pz(z)) : c.moveTo(px(x), pz(z))));
    c.stroke();
  };
  c.save();
  c.lineJoin = 'round';
  c.lineCap = 'square';
  const all = [
    ...w.paths.map((path) => ({ path, width: WALKWAY })),
    ...(w.narrow ?? []).map((path) => ({ path, width: NARROW })),
  ];
  // First the lines on either side, then the walkway over them: so they stay open where walkways meet.
  for (const [extra, color] of [
    [0.16, '#c9a634'],
    [0, '#4b665c'],
  ] as const) {
    c.strokeStyle = color;
    for (const { path, width } of all) {
      c.lineWidth = (width + extra) * S;
      trace(path);
    }
  }
  // Now and then, somebody on foot.
  c.fillStyle = 'rgba(232,238,242,.5)';
  for (const { path, width } of all) {
    if (width < WALKWAY) continue;
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1]!, path[i]!];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let s = 2.2; s < len - 1.5; s += 8) {
        c.save();
        c.translate(px(a[0] + ((b[0] - a[0]) * s) / len), pz(a[1] + ((b[1] - a[1]) * s) / len));
        c.scale(S * 0.42, S * 0.42);
        walker(c);
        c.restore();
      }
    }
  }
  for (const r of w.crossings) {
    c.fillStyle = '#565c61';
    c.fillRect(px(r.x0), pz(r.z0), (r.x1 - r.x0) * S, (r.z1 - r.z0) * S);
  }
  c.fillStyle = 'rgba(236,240,243,.82)';
  for (const r of crossingStripes(floorId))
    c.fillRect(px(r.x0), pz(r.z0), (r.x1 - r.x0) * S, (r.z1 - r.z0) * S);
  c.restore();
}
/** A walking figure, two units high. */
function walker(c: Ground): void {
  c.beginPath();
  c.arc(0.05, -0.86, 0.17, 0, Math.PI * 2);
  c.fill();
  c.lineWidth = 0.2;
  c.strokeStyle = c.fillStyle;
  c.lineCap = 'round';
  for (const line of [
    [0, -0.5, 0, 0.1],
    [0, 0.1, 0.3, 0.8],
    [0, 0.1, -0.32, 0.75],
    [0, -0.48, 0.36, -0.08],
    [0, -0.48, -0.32, -0.1],
  ] as const) {
    c.beginPath();
    c.moveTo(line[0], line[1]);
    c.lineTo(line[2], line[3]);
    c.stroke();
  }
}

/** Light that does not get into corners and under things, and the pools of light below the lamps. */
function paintLight(
  c: Ground,
  floorId: string,
  w: number,
  d: number,
  px: ToPixels,
  pz: ToPixels,
  S: number,
): void {
  const bays = Math.max(3, Math.round(w / 8));
  const step = (w - 0.8) / bays;
  for (let i = 0; i < bays; i++)
    for (let k = 0; k < 4; k++) {
      const [x, y] = [px(-w / 2 + 0.4 + (i + 0.5) * step), pz(-d / 2 + ((k + 0.5) * d) / 4)];
      const R = 4.4 * S;
      const g = c.createRadialGradient(x, y, 0, x, y, R);
      g.addColorStop(0, 'rgba(255,246,226,.11)');
      g.addColorStop(1, 'rgba(255,246,226,0)');
      c.fillStyle = g;
      c.fillRect(x - R, y - R, 2 * R, 2 * R);
    }
  for (const [x0, y0, x1, y1] of [
    [0, 0, 0, 1],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [1, 0, 0, 0],
  ] as const) {
    const [W, H] = [w * S, d * S];
    const reach = 1.9 * S;
    const at = (u: number, size: number) => u * size;
    const along = (a: number, b: number, size: number) => (a === b ? 0 : a < b ? reach : size - reach);
    const g = c.createLinearGradient(
      at(x0, W),
      at(y0, H),
      x0 === x1 ? 0 : along(x0, x1, W),
      y0 === y1 ? 0 : along(y0, y1, H),
    );
    g.addColorStop(0, 'rgba(12,16,22,.4)');
    g.addColorStop(1, 'rgba(12,16,22,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
  }
  void floorId;
}
/** Soft dark rims around whatever stands on the floor. */
function paintContact(
  c: Ground,
  floorId: string,
  placements: Record<string, MachinePlacement>,
  px: ToPixels,
  pz: ToPixels,
  S: number,
): void {
  c.save();
  c.shadowColor = 'rgba(8,11,16,.62)';
  c.shadowBlur = 0.75 * S;
  c.fillStyle = 'rgba(24,29,35,.55)';
  for (const o of [...obstaclesOn(floorId, placements), ...walkAreas(floorId)]) {
    if (/^(Stands|Walkway|Bollard|Stairs|Bench|Table)/.test(o.name)) continue;
    const { x0, z0, x1, z1 } = o.rect;
    c.fillRect(px(x0 + 0.15), pz(z0 + 0.15), (x1 - x0 - 0.3) * S, (z1 - z0 - 0.3) * S);
  }
  c.restore();
}

/**
 * Painted epoxy floor: zones, walkways, hatching, machine pads and stencilled names in a single texture. It stops now
 * and then, so that the painting can be spread over several pictures.
 */
export function* paintFloor(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  floor: FloorDef,
  w: number,
  d: number,
  placements: Record<string, MachinePlacement>,
  width: number,
  /** Whether people walk here (see people.ts). */
  walked = false,
): Generator<void, void, void> {
  const S = width / w;
  // Whole blocks of 4×4 pixels, for graphics cards that take them packed.
  canvas.width = Math.round((w * S) / 4) * 4;
  canvas.height = Math.round((d * S) / 4) * 4;
  // Its pixels are read afterwards, so it is painted where they can be read at once.
  const c = canvas.getContext('2d', { willReadFrequently: true }) as Ground;
  const W = w * S;
  const H = d * S;
  const px = (x: number) => (x + w / 2) * S;
  const pz = (z: number) => (z + d / 2) * S;
  const rect = (x0: number, z0: number, x1: number, z1: number) =>
    [px(x0), pz(z0), (x1 - x0) * S, (z1 - z0) * S] as const;
  const r = seeded(floor.id.charCodeAt(1) * 97 + floor.level);

  c.fillStyle = '#565c61';
  c.fillRect(0, 0, W, H);
  for (const dep of departmentsOnFloor(floor.id)) {
    const { x0, z0, x1, z1 } = dep.zone;
    c.fillStyle = '#636a6f';
    c.fillRect(...rect(x0, z0, x1, z1));
  }
  // uneven sheen of a real floor: large soft patches, then fine grain
  for (let i = 0; i < 130; i++) {
    const x = r() * W;
    const y = r() * H;
    const R = (1.5 + r() * 5) * S;
    const g = c.createRadialGradient(x, y, 0, x, y, R);
    const tone = r() > 0.5 ? '255,255,255' : '20,24,28';
    g.addColorStop(0, `rgba(${tone},${0.05 * r()})`);
    g.addColorStop(1, `rgba(${tone},0)`);
    c.fillStyle = g;
    c.fillRect(x - R, y - R, R * 2, R * 2);
  }
  yield;
  for (const _ of speckles(c, W, H, 14000, 0.06)) yield;
  // expansion joints
  c.strokeStyle = 'rgba(30,36,42,.28)';
  c.lineWidth = Math.max(1, 0.04 * S);
  for (let x = 0; x <= w; x += 6) c.strokeRect(x * S, -2, 0, H + 4);
  for (let z = 0; z <= d; z += 6) c.strokeRect(-2, z * S, W + 4, 0);

  yield;
  // walkway along the aisle
  const a = AISLE[floor.id];
  if (a) {
    const [x0, x1] = [-w / 2 + 1, a.x1 + 2];
    c.fillStyle = '#4c6b5e';
    c.fillRect(...rect(x0, a.z - 1.1, x1, a.z + 1.1));
    c.fillStyle = '#d4ab2c';
    for (const z of [a.z - 1.1, a.z + 1.0]) c.fillRect(...rect(x0, z, x1, z + 0.1));
    c.fillStyle = 'rgba(235,240,244,.5)';
    for (let x = x0 + 4; x < x1 - 1; x += 9) {
      // walking direction
      c.beginPath();
      c.moveTo(px(x), pz(a.z - 0.35));
      c.lineTo(px(x + 0.8), pz(a.z));
      c.lineTo(px(x), pz(a.z + 0.35));
      c.lineTo(px(x + 0.25), pz(a.z));
      c.fill();
    }
  }

  for (const dep of departmentsOnFloor(floor.id)) {
    const { x0, z0, x1, z1 } = dep.zone;
    c.globalAlpha = 0.75;
    c.strokeStyle = dep.color;
    c.lineWidth = 0.14 * S;
    c.strokeRect(...rect(x0, z0, x1, z1));
    c.globalAlpha = 0.4;
    c.fillStyle = '#e8edf1';
    c.font = `700 ${1.15 * S}px ${FONT}`;
    c.textBaseline = 'bottom';
    c.textAlign = 'left';
    c.fillText(dep.short.toUpperCase(), px(x0) + 0.7 * S, pz(z1) - 0.4 * S);
    c.globalAlpha = 1;
  }

  yield;
  paintContact(c, floor.id, placements, px, pz, S);
  yield;
  if (walked) paintWalks(c, floor.id, px, pz, S);

  // machine pads: worn darker apron, caution corners and the machine's identifier in front of it
  for (const m of MACHINES) {
    if (m.floorId !== floor.id || m.type === 'asrs') continue;
    const p = placements[m.id] ?? m;
    const [fw, fd] = PROFILES[m.type].footprint;
    c.save();
    c.translate(px(p.x), pz(p.z));
    c.rotate((p.rotation * Math.PI) / 180);
    c.fillStyle = 'rgba(34,40,46,.35)';
    c.fillRect((-fw / 2 - 0.12) * S, (-fd / 2 - 0.12) * S, (fw + 0.24) * S, (fd + 0.24) * S);
    c.font = `700 ${0.42 * S}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'top';
    c.fillStyle = 'rgba(240,244,248,.78)';
    c.fillText(m.id, 0, (fd / 2 + 1.12) * S);
    c.restore();
  }

  yield;
  for (const area of RESTRICTED_AREAS[floor.id] ?? []) {
    const { x0, z0, x1, z1 } = area.rect;
    c.save();
    c.beginPath();
    c.rect(...rect(x0, z0, x1, z1));
    c.clip();
    c.strokeStyle = 'rgba(222,176,40,.24)';
    c.lineWidth = 0.45 * S;
    for (let k = x0 - (z1 - z0); k < x1; k += 1.8) {
      c.beginPath();
      c.moveTo(px(k), pz(z1));
      c.lineTo(px(k + (z1 - z0)), pz(z0));
      c.stroke();
    }
    c.restore();
    c.strokeStyle = 'rgba(222,176,40,.8)';
    c.lineWidth = 0.12 * S;
    c.strokeRect(...rect(x0, z0, x1, z1));
  }
  // tyre marks along the aisle
  if (a) {
    c.strokeStyle = 'rgba(25,28,32,.10)';
    c.lineWidth = 0.16 * S;
    for (let i = 0; i < 7; i++) {
      const z = a.z + (r() - 0.5) * 1.8;
      c.beginPath();
      c.moveTo(px(a.x0 + r() * 6), pz(z));
      c.bezierCurveTo(
        px(-5),
        pz(z + (r() - 0.5) * 2),
        px(4),
        pz(z + (r() - 0.5) * 2),
        px(a.x1 - r() * 6),
        pz(z),
      );
      c.stroke();
    }
  }
  yield;
  paintLight(c, floor.id, w, d, px, pz, S);
}

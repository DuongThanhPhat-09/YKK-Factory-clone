import { buildingById, BUILDINGS, type MachinePlacement } from '@twin/shared';
import { paintFloor } from '../building/floorTexture';

/** What there is to know to paint a floor. */
export interface Order {
  floorId: string;
  /** In pixels. */
  width: number;
  placements: Record<string, MachinePlacement>;
  /** Whether people walk here, and the walkways have to be painted. */
  walked: boolean;
}

/** A picture at one size, four bytes a pixel. */
export interface Level {
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer>;
}

const floorById = new Map(BUILDINGS.flatMap((b) => b.floors).map((f) => [f.id, f]));

export function paint(canvas: HTMLCanvasElement | OffscreenCanvas, o: Order): Generator<void, void, void> {
  const floor = floorById.get(o.floorId)!;
  const b = buildingById.get(floor.buildingId)!;
  return paintFloor(canvas, floor, b.width, b.depth, o.placements, o.width, o.walked);
}

/** Turns a picture upside down, as graphics cards want it. */
export function upended({ width, height, data }: Level): Level {
  const out = new Uint8ClampedArray(data.length);
  const row = width * 4;
  for (let y = 0; y < height; y++) out.set(data.subarray(y * row, (y + 1) * row), (height - 1 - y) * row);
  return { width, height, data: out };
}

/** The same picture at half the size: each pixel is the average of four. It has to be opaque. */
export function half({ width: w, height: h, data }: Level): Level {
  const [W, H] = [Math.max(1, w >> 1), Math.max(1, h >> 1)];
  const out = new Uint8ClampedArray(W * H * 4);
  const right = w > 1 ? 4 : 0;
  const below = h > 1 ? w * 4 : 0;
  for (let y = 0, to = 0; y < H; y++) {
    let a = y * 2 * w * 4;
    for (let x = 0; x < W; x++, a += 8, to += 4) {
      const [b, c] = [a + right, a + below];
      const d = c + right;
      out[to] = (data[a]! + data[b]! + data[c]! + data[d]! + 2) >> 2;
      out[to + 1] = (data[a + 1]! + data[b + 1]! + data[c + 1]! + data[d + 1]! + 2) >> 2;
      out[to + 2] = (data[a + 2]! + data[b + 2]! + data[c + 2]! + data[d + 2]! + 2) >> 2;
      out[to + 3] = 255;
    }
  }
  return { width: W, height: H, data: out };
}

/** A picture at every size down to a single pixel, for looking at it from further and further away. */
export function levels(whole: Level): Level[] {
  const out = [whole];
  for (let l = whole; l.width > 1 || l.height > 1;) out.push((l = half(l)));
  return out;
}

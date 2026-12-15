import * as THREE from 'three';
import type { Asked, Painted } from './painter';
import { type Order, paint } from './pixels';

type Level = Painted['levels'][number];

type Waiting<T> = Generator<'wait' | void, T, void>;

/** Bytes of a picture handed to the graphics card between two others. All at once, they would hold it up. */
const LOAD = 4e6;
const FONT = '700 20px "Inter Variable"';

let painter: Worker | null = null;
let unable = typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined';
let tickets = 0;
const finished = new Map<number, (levels: Level[]) => void>();

function hire(): Worker {
  if (painter) return painter;
  const w = new Worker(new URL('./painter.ts', import.meta.url), { type: 'module', name: 'painter' });
  w.onmessage = (e: MessageEvent<Painted>) => {
    finished.get(e.data.ticket)?.(e.data.levels);
    finished.delete(e.data.ticket);
  };
  // Then the page has to paint by itself.
  w.onerror = () => dismiss(true);
  return (painter = w);
}
function dismiss(failed = false): void {
  unable ||= failed;
  painter?.terminate();
  painter = null;
  finished.clear();
}
/** Nothing is left to be painted for now, and the worker's memory can go. */
export const rest = (): void => dismiss();

/** Whether paintings can be packed. They take an eighth of the room then, so that all of them can stay. */
export const canPack = (gl: THREE.WebGLRenderer): boolean =>
  !unable && gl.extensions.has('WEBGL_compressed_texture_s3tc_srgb');

/** The painted surface of a floor, complete on the graphics card. */
export function* painting(gl: THREE.WebGLRenderer, order: Order): Waiting<THREE.Texture> {
  const packed = canPack(gl);
  const done = unable ? null : yield* elsewhere({ ...order, packed });
  if (!done) return yield* here(gl, order);
  return packed ? sentPacked(gl, done) : yield* sent(gl, done);
}

function* elsewhere(order: Omit<Asked, 'ticket'>): Waiting<Level[] | null> {
  // One at a time, so that what is urgent does not stand in a queue.
  while (finished.size > 0) yield 'wait';
  const ticket = ++tickets;
  let got: Level[] | null = null;
  finished.set(ticket, (l) => (got = l));
  hire().postMessage({ ...order, ticket } satisfies Asked);
  while (!got && finished.has(ticket)) yield 'wait';
  return got;
}

function dressed<T extends THREE.Texture>(map: T): T {
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}

/** Sends a packed picture over. It is small enough to go at once. */
function sentPacked(gl: THREE.WebGLRenderer, all: Level[]): THREE.Texture {
  const { width, height } = all[0]!;
  const map = dressed(new THREE.CompressedTexture(all, width, height, THREE.RGB_S3TC_DXT1_Format));
  gl.initTexture(map);
  // It is on the graphics card now: no need to hold it twice.
  for (const l of map.mipmaps as Partial<Level>[]) delete l.data;
  return map;
}

/** Sends a picture over, a few strips at a time. */
function* sent(gl: THREE.WebGLRenderer, all: readonly Level[]): Waiting<THREE.Texture> {
  const { width, height } = all[0]!;
  const map = dressed(new THREE.DataTexture(null, width, height));
  map.mipmaps = all.map((l) => ({ ...l, data: null })) as never;
  let whole = false;
  try {
    // First only the room for it.
    map.source.dataReady = false;
    gl.initTexture(map);
    let load = 0;
    for (const [i, level] of all.entries()) {
      const from = new THREE.DataTexture(level.data, level.width, level.height);
      const rows = Math.max(1, Math.floor(LOAD / (level.width * 4)));
      for (let y = 0; y < level.height; y += rows) {
        const end = Math.min(level.height, y + rows);
        const part = new THREE.Box2(new THREE.Vector2(0, y), new THREE.Vector2(level.width, end));
        gl.copyTextureToTexture(from, map, part, part.min, 0, i);
        load += (end - y) * level.width * 4;
        if (load < LOAD / 2) continue;
        load = 0;
        yield 'wait';
      }
    }
    whole = true;
    return map;
  } finally {
    // Given up halfway.
    if (!whole) map.dispose();
  }
}

/** For browsers that cannot paint beside the page. */
function* here(gl: THREE.WebGLRenderer, order: Order): Waiting<THREE.Texture> {
  // Text painted before its font is there would stay in another one.
  let font = document.fonts.check(FONT);
  if (!font) void document.fonts.load(FONT).finally(() => (font = true));
  while (!font) yield 'wait';
  const canvas = document.createElement('canvas');
  yield* paint(canvas, order);
  const map = dressed(new THREE.CanvasTexture(canvas));
  // It is on the graphics card now: no need to hold it twice.
  map.onUpdate = () => {
    canvas.width = canvas.height = 0;
  };
  yield 'wait';
  gl.initTexture(map);
  return map;
}

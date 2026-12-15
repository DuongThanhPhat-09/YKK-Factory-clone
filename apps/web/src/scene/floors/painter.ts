import inter from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url';
import { type Level, levels, type Order, paint, upended } from './pixels';
import { squeeze } from './squeeze';

/* Floors are painted beside the page: a large one takes a quarter of a second. */
export interface Asked extends Order {
  ticket: number;
  /** Whether the graphics card can read packed pictures. */
  packed: boolean;
}
export interface Painted {
  ticket: number;
  /** From the whole picture down to a single pixel, the bottom row first. */
  levels: { width: number; height: number; data: Uint8Array<ArrayBuffer> }[];
}

const font = new FontFace('Inter Variable', `url(${inter}) format('woff2')`, { weight: '100 900' });
(self as unknown as { fonts: FontFaceSet }).fonts.add(font);
// Without it, names are painted in the next best one.
const lettered = font.load().catch(() => undefined);

onmessage = async (e: MessageEvent<Asked>) => {
  await lettered;
  const { ticket, packed } = e.data;
  const canvas = new OffscreenCanvas(1, 1);
  for (const _ of paint(canvas, e.data));
  const { width, height } = canvas;
  const { data } = canvas
    .getContext('2d', { willReadFrequently: true })!
    .getImageData(0, 0, width, height) as unknown as Level;
  const all = levels(upended({ width, height, data })).map((l) => ({
    width: l.width,
    height: l.height,
    data: packed ? squeeze(l) : new Uint8Array(l.data.buffer),
  }));
  postMessage({ ticket, levels: all } satisfies Painted, { transfer: all.map((l) => l.data.buffer) });
};

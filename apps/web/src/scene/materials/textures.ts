import * as THREE from 'three';
import { speckles } from './noise';

export { seeded, speckles } from './noise';

// ------------------------------------------------------------------ procedural textures

export function canvasTexture(
  w: number,
  h: number,
  draw: (c: CanvasRenderingContext2D) => void,
  repeat?: [number, number],
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

export function speckle(...args: Parameters<typeof speckles>): void {
  for (const _ of speckles(...args));
}

/** Vertical standing-seam cladding. */
export const claddingTexture = canvasTexture(
  128,
  128,
  (c) => {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 128, 128);
    for (let x = 0; x < 128; x += 16) {
      const g = c.createLinearGradient(x, 0, x + 16, 0);
      g.addColorStop(0, 'rgba(0,0,0,.30)');
      g.addColorStop(0.15, 'rgba(255,255,255,.4)');
      g.addColorStop(0.3, 'rgba(0,0,0,.02)');
      g.addColorStop(1, 'rgba(0,0,0,.06)');
      c.fillStyle = g;
      c.fillRect(x, 0, 16, 128);
    }
  },
  [1, 1],
);

export function signTexture(text: string, sub: string): THREE.CanvasTexture {
  return canvasTexture(1024, 192, (c) => {
    c.clearRect(0, 0, 1024, 192);
    c.fillStyle = '#f3f8ff';
    c.textBaseline = 'middle';
    c.font = '700 104px "Inter Variable", Arial, sans-serif';
    c.fillText(text, 12, 70);
    c.fillStyle = '#7fe3ff';
    c.font = '500 46px "Inter Variable", Arial, sans-serif';
    c.fillText(sub, 16, 156);
  });
}

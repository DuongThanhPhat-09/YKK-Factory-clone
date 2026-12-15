import type { Level } from './pixels';

/* Rows and columns of a small tile in which any threshold is spread evenly. */
const THRESHOLD = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((n) => (n + 0.5) / 16);
/** Of the four colours of a block, the two ends are written first. */
const INDEX = [1, 3, 2, 0];

const down = (v: number, steps: number) => Math.max(0, Math.floor((v * steps) / 255));
const up = (v: number, steps: number) => Math.min(steps, Math.ceil((v * steps) / 255));

/**
 * Packs an opaque picture into the BC1 form that graphics cards read as it is: half a byte a pixel instead of four.
 * Every block of 4×4 pixels gets two colours and steps between them. The colours are rounded away from each other, and
 * pixels are strewn between the steps, so that soft gradients stay soft.
 */
export function squeeze({ width: w, height: h, data }: Level): Uint8Array<ArrayBuffer> {
  const [W, H] = [Math.ceil(w / 4), Math.ceil(h / 4)];
  const out = new Uint8Array(W * H * 8);
  const r = new Uint8Array(16);
  const g = new Uint8Array(16);
  const b = new Uint8Array(16);
  for (let by = 0, to = 0; by < H; by++)
    for (let bx = 0; bx < W; bx++, to += 8) {
      let [r0, g0, b0, r1, g1, b1, rs, gs, bs] = [255, 255, 255, 0, 0, 0, 0, 0, 0];
      for (let i = 0; i < 16; i++) {
        const x = Math.min(w - 1, bx * 4 + (i & 3));
        const y = Math.min(h - 1, by * 4 + (i >> 2));
        const at = (y * w + x) * 4;
        const [R, G, B] = [data[at]!, data[at + 1]!, data[at + 2]!];
        r[i] = R;
        g[i] = G;
        b[i] = B;
        rs += R;
        gs += G;
        bs += B;
        if (R < r0) r0 = R;
        if (R > r1) r1 = R;
        if (G < g0) g0 = G;
        if (G > g1) g1 = G;
        if (B < b0) b0 = B;
        if (B > b1) b1 = B;
      }
      // Red and blue may go up where green goes down: then the line between the two colours runs the other way.
      let [rg, bg] = [0, 0];
      for (let i = 0; i < 16; i++) {
        rg += (r[i]! - rs / 16) * (g[i]! - gs / 16);
        bg += (b[i]! - bs / 16) * (g[i]! - gs / 16);
      }
      const [lr, lg, lb] = [down(r0, 31), down(g0, 63), down(b0, 31)];
      const [hr, hg, hb] = [up(r1, 31), up(g1, 63), up(b1, 31)];
      const [R1, R0] = rg < 0 ? [lr, hr] : [hr, lr];
      const [B1, B0] = bg < 0 ? [lb, hb] : [hb, lb];
      let c1 = (R1 << 11) | (hg << 5) | B1;
      let c0 = (R0 << 11) | (lg << 5) | B0;
      // The larger number has to come first, or the block would mean three colours and a hole.
      const turned = c1 < c0;
      if (turned) [c0, c1] = [c1, c0];
      const [ar, ag, ab] = [
        ((turned ? R1 : R0) * 255) / 31,
        ((turned ? hg : lg) * 255) / 63,
        ((turned ? B1 : B0) * 255) / 31,
      ];
      const dr = ((turned ? R0 : R1) * 255) / 31 - ar;
      const dg = ((turned ? lg : hg) * 255) / 63 - ag;
      const db = ((turned ? B0 : B1) * 255) / 31 - ab;
      const len = dr * dr + dg * dg + db * db;
      let bits = 0;
      if (len > 0)
        for (let i = 15; i >= 0; i--) {
          const t = (((r[i]! - ar) * dr + (g[i]! - ag) * dg + (b[i]! - ab) * db) / len) * 3;
          const step = Math.min(3, Math.max(0, Math.floor(t + THRESHOLD[i]!)));
          bits = (bits << 2) | INDEX[step]!;
        }
      out[to] = c1 & 255;
      out[to + 1] = c1 >> 8;
      out[to + 2] = c0 & 255;
      out[to + 3] = c0 >> 8;
      out[to + 4] = bits & 255;
      out[to + 5] = (bits >> 8) & 255;
      out[to + 6] = (bits >> 16) & 255;
      out[to + 7] = (bits >> 24) & 255;
    }
  return out;
}

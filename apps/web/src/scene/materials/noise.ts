/** What can be painted on, in the page or beside it. */
export type Ground = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Deterministic noise, so the scene looks the same on every load. */
export function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** Fine grain. It stops after every few thousand grains, for those who do not want to wait for all of them. */
export function* speckles(
  c: Ground,
  w: number,
  h: number,
  count: number,
  alpha: number,
  seed = 7,
): Generator<void, void, void> {
  const r = seeded(seed);
  for (let i = 0; i < count; i++) {
    const v = r() > 0.5 ? 255 : 0;
    c.fillStyle = `rgba(${v},${v},${v},${alpha * r()})`;
    const s = 1 + r() * 2;
    c.fillRect(r() * w, r() * h, s, s);
    if (i % 3000 === 2999) yield;
  }
}

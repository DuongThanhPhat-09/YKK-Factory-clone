import type { Intersection } from '@react-three/fiber';

/*
 * Which of several things under the pointer a click goes to. Everything that can be clicked is caught by a simple
 * invisible volume, a little larger than what it stands for: a machine by its whole box, a worker by a column, goods by
 * a box around them. Where such volumes overlap, the nearest one alone would often be the wrong one: the box of a loom
 * takes in the operator standing at it, and the goods at an infeed cover the stop button beside them.
 *
 * So the nearest hit wins, unless a more specific thing is hit just behind it, within PICK_DEPTH: then that one does.
 * Something further back is hidden behind what is in front, and cannot be picked through it.
 */
export const PICK = { machine: 0, door: 1, goods: 2, person: 3, control: 4 } as const;
export type PickRank = (typeof PICK)[keyof typeof PICK];

/** How far behind the first hit a more specific target still counts as being at the same place, in metres. */
export const PICK_DEPTH = 0.8;

/** Marks an object as a target of the given rank. */
export const pickRank = (rank: PickRank) => ({ pick: rank });

const rankOf = (h: Pick<Intersection, 'object'>): number | undefined => {
  const r = h.object.userData['pick'] as unknown;
  return typeof r === 'number' ? r : undefined;
};

/** The hit that takes the pointer, from hits sorted nearest first. */
export function picked<T extends Pick<Intersection, 'object' | 'distance'>>(hits: readonly T[]): T | null {
  let best: T | null = null;
  let bestRank = -1;
  const first = hits.find((h) => rankOf(h) !== undefined);
  if (!first) return null;
  for (const h of hits) {
    if (h.distance > first.distance + PICK_DEPTH) break;
    const r = rankOf(h);
    if (r !== undefined && r > bestRank) {
      best = h;
      bestRank = r;
    }
  }
  return best;
}

/**
 * Whether the handler of an object of this rank, hit at `distance`, should leave the event to a more specific target
 * just behind it. It then returns without stopping the event, which goes on to that target.
 */
export function yields(
  e: { intersections: readonly Pick<Intersection, 'object' | 'distance'>[]; distance: number },
  rank: PickRank,
): boolean {
  const best = picked(e.intersections);
  if (!best) return false;
  const r = rankOf(best)!;
  return r > rank && best.distance > e.distance - 1e-6;
}

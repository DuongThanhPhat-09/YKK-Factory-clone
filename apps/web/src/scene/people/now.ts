import type { PersonStep } from '@twin/shared';
import { playback } from '../flow/FlowGoods';

/** What somebody is doing at the time shown, and before and after that as far as it is known. */
export interface Now {
  step: PersonStep;
  t: number;
  prev: PersonStep | null;
  next: PersonStep | null;
}

/** Fills `out`, if it is given, so that nothing new has to be made for every picture. */
export function personNow(i: number, out = {} as Now): Now | null {
  const steps = playback.playing?.people?.[i]?.steps;
  if (!steps || steps.length === 0) return null;
  const t = playback.time;
  let k = 0;
  for (let n = 1; n < steps.length; n++) if (steps[n]!.t0 <= t + 1e-9) k = n;
  out.step = steps[k]!;
  out.t = t;
  out.prev = steps[k - 1] ?? null;
  out.next = steps[k + 1] ?? null;
  return out;
}

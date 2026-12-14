import { type PersonStep, personStepAt } from '@twin/shared';
import { playback } from '../flow/FlowGoods';

/** What somebody is doing at the time shown. */
export function personNow(i: number): { step: PersonStep; t: number } | null {
  const steps = playback.playing?.people?.[i]?.steps;
  const t = playback.time;
  const step = steps && personStepAt(steps, t);
  return step ? { step, t } : null;
}

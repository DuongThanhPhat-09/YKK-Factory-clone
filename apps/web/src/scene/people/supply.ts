import type { MachineStatus, PersonStep } from '@twin/shared';
import { processing, statusOf } from '../../store/live';

const STOPPED: ReadonlySet<MachineStatus> = new Set(['FAULT', 'MAINTENANCE', 'OFFLINE']);
/** Whether a machine makes something now: it has a job, and it is not stopped. */
export const produces = (id: string): boolean => processing(id) && !STOPPED.has(statusOf(id));

/**
 * Which rounds at a packing table have a product to pack. Each is decided when it begins, from what the machine that
 * feeds the table does at that moment, and stays so: a round that has begun is finished even if the machine stops,
 * and one without a product is waited through even if it starts. Paused, nothing begins, so nothing changes. Every
 * product that is packed in the picture was being made by the machine when it came.
 */
export class Supply {
  private readonly decided = new WeakMap<PersonStep, boolean[]>();

  constructor(private readonly makes: () => boolean) {}

  readonly has = (step: PersonStep, round: number): boolean => {
    let rounds = this.decided.get(step);
    if (!rounds) this.decided.set(step, (rounds = []));
    return (rounds[round] ??= this.makes());
  };
}

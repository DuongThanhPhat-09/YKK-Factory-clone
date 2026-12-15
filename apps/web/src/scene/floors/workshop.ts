/**
 * Work that is done a little at a time, between two pictures. It answers `'wait'` when it cannot go on before the next
 * one, for example because the graphics driver is busy with something it was given.
 */
export type Work = Generator<'wait' | void, void, void>;

interface Job {
  work: Work;
  state: 'open' | 'done';
}

/** Does jobs in the order in which they are wanted at the moment, within the time there is. */
export class Workshop {
  private readonly jobs = new Map<string, Job>();
  private order: readonly string[] = [];

  constructor(
    private readonly make: (key: string) => Work,
    private readonly now: () => number = () => performance.now(),
  ) {}

  /**
   * Says what is wanted, the most urgent first. Jobs that were begun and are still wanted go on where they stopped;
   * those no longer wanted are given up, and begin anew if they are wanted again.
   */
  plan(keys: readonly string[]): void {
    this.order = keys;
    for (const key of this.jobs.keys()) if (!keys.includes(key)) this.forget(key);
  }

  done(key: string): boolean {
    return this.jobs.get(key)?.state === 'done';
  }
  get idle(): boolean {
    return this.order.every((k) => this.done(k));
  }

  /**
   * Works for about `budget` milliseconds; a step that was begun is finished. A job that has to wait lets the next one
   * go on meanwhile.
   */
  run(budget: number): void {
    const until = this.now() + budget;
    for (const key of this.order) {
      if (this.now() >= until) return;
      let job = this.jobs.get(key);
      if (!job) this.jobs.set(key, (job = { work: this.make(key), state: 'open' }));
      while (job.state === 'open' && this.now() < until) {
        let step: IteratorResult<'wait' | void, void>;
        try {
          step = job.work.next();
        } catch (e) {
          // What could not be prepared is made when it is drawn, and fails there if it has to.
          console.error(`Preparing ${key} failed`, e);
          job.state = 'done';
          break;
        }
        if (step.done) job.state = 'done';
        else if (step.value === 'wait') break;
      }
    }
  }

  /** Gives a job up. */
  forget(key: string): void {
    this.jobs.get(key)?.work.return();
    this.jobs.delete(key);
  }
  close(): void {
    for (const key of [...this.jobs.keys()]) this.forget(key);
    this.order = [];
  }
}

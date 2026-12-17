import type { LiveState, ServerMessage } from '@twin/shared';
import { SimulationEngine } from '@twin/shared/engine/engine';
import { CALM_TICK_MIN } from '@twin/shared/engine/state';

/**
 * Real time between two messages. At 1x, one step runs in that time: the whole factory, from the machines to the doors,
 * follows this one clock at 3.75 times real time (see CALM_TICK_MIN). Nothing is slowed down on its own.
 */
export const LOOP_MS = 500;
export const SPEEDS = [1, 2, 5] as const;
/** Simulated minutes before anybody looks, so that vehicles are on their way and machines at work from the start. */
export const WARM_UP_MIN = 90;

export type Order =
  | { action: 'pause' | 'resume' | 'reset' }
  | { action: 'speed'; speed: number }
  /** Nobody is looking: no calculations until somebody does. */
  | { action: 'sleep' | 'wake' }
  /** Stops or restarts one machine, whether the factory runs or not. */
  | { action: 'machine'; machineId: string; pause: boolean };

/**
 * The one clock and the one state behind everything on screen. No database, no server and no randomness: the same
 * start always leads to the same factory.
 */
export class Runner {
  engine = Runner.start();
  running = true;
  speed = 1;
  private asleep = false;

  constructor(private readonly send: (message: ServerMessage) => void) {}

  private static start(): SimulationEngine {
    const engine = SimulationEngine.create(undefined, true);
    engine.runFor(WARM_UP_MIN);
    engine.drainEvents();
    engine.tickMin = CALM_TICK_MIN;
    return engine;
  }

  /** One period of the loop. */
  tick(): void {
    if (!this.running || this.asleep) return;
    for (let i = 0; i < this.speed; i++) this.engine.step();
    // Nobody keeps a history here.
    this.engine.drainEvents();
    this.publish('tick');
  }

  publish(type: ServerMessage['type']): void {
    this.send({ type, data: this.state() });
    // The next message tells how vehicles and doors went on from here.
    this.engine.flow.fleet.clearTrails();
  }
  state(): LiveState {
    return this.engine.live({ running: this.running, speed: this.speed }, 0);
  }

  order(o: Order): void {
    switch (o.action) {
      case 'pause':
      case 'resume':
        this.running = o.action === 'resume';
        return this.publish('tick');
      case 'speed':
        if (!(SPEEDS as readonly number[]).includes(o.speed)) return;
        this.speed = o.speed;
        return this.publish('tick');
      case 'reset':
        this.engine = Runner.start();
        this.running = true;
        return this.publish('snapshot');
      case 'sleep':
      case 'wake':
        this.asleep = o.action === 'sleep';
        return;
      case 'machine':
        try {
          if (o.pause) this.engine.pauseMachine(o.machineId);
          else this.engine.resumeMachine(o.machineId);
        } catch {
          // Asked twice, or for a machine that cannot: the next message shows how it stands.
        }
        // Seen at once, also while the factory as a whole is paused.
        this.engine.drainEvents();
        return this.publish('tick');
    }
  }
}

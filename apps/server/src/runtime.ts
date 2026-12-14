import { type MachinePlacement, MACHINES, PROFILES, type ServerMessage } from '@twin/shared';
import {
  clearSimulation,
  type Db,
  FLOW_RETAIN_MIN,
  loadSnapshot,
  persistEvents,
  pruneHistory,
  reconcile,
  saveSnapshot,
  seedStructure,
} from './db';
import { SimulationEngine } from '@twin/shared/engine/engine';
import { DAY_MIN, type EngineState, newEvents } from '@twin/shared/engine/state';

/** Real-time loop period. At 1x, one engine step (0.25 simulated minutes) runs per period. */
const LOOP_MS = 500;
const SNAPSHOT_EVERY = 20;
const PRUNE_EVERY = 600;
/** Simulated history generated on first start and on reset. */
export const HISTORY_MIN = DAY_MIN;
export const SPEEDS = [1, 2, 5] as const;

/** Adds demonstration maintenance tasks around the current time. */
function seedMaintenance(engine: SimulationEngine): void {
  const t = engine.state.t;
  const plan: [string, string, 'PREVENTIVE' | 'CORRECTIVE' | 'INSPECTION', number, number, string][] = [
    ['WVG-03', 'Heddle and reed inspection', 'PREVENTIVE', 240, 30, 'Demonstration task.'],
    ['DYE-02', 'Circulation pump seal check', 'PREVENTIVE', -180, 45, 'Waiting for a production window.'],
    ['SLD-FORM-01', 'Press die change', 'PREVENTIVE', 480, 40, ''],
    ['CFM-02', 'Mandrel bearing inspection', 'INSPECTION', -60, 20, ''],
    ['VMD-01', 'Heater band calibration', 'PREVENTIVE', 720, 35, ''],
    ['PCK-02', 'Sealer head cleaning', 'PREVENTIVE', 120, 15, ''],
    ['ASRS-02', 'Crane rail inspection', 'INSPECTION', 1440, 30, ''],
    ['MEL-01', 'Punch tool replacement', 'CORRECTIVE', 60, 25, 'Raised after recent vibration warnings.'],
    ['DRY-01', 'Fan belt tension check', 'PREVENTIVE', 2880, 20, ''],
  ];
  for (const [machineId, title, type, offset, durationMin, notes] of plan) {
    engine.createTask({
      machineId,
      title,
      type,
      dueMinute: t + offset,
      durationMin,
      autoStart: false,
      notes,
    });
  }
}

/** A fresh engine with a simulated day of history behind it. Same seed, same history. */
export function createWarmEngine(seed?: number, layout: readonly MachinePlacement[] = []): SimulationEngine {
  const engine = SimulationEngine.create(seed);
  engine.setLayout(layout);
  // Two services during the historical day, so maintenance history is not empty.
  for (const [machineId, at] of [
    ['WVG-05', 360],
    ['DYE-04', 900],
    ['SLD-ASSY-01', 600],
    ['VCH-01', 1080],
  ] as const) {
    const type = MACHINES.find((m) => m.id === machineId)!.type;
    engine.createTask({
      machineId,
      title: `${PROFILES[type].label} service`,
      type: 'PREVENTIVE',
      dueMinute: at,
      durationMin: 20,
      autoStart: true,
      notes: 'Routine demonstration service.',
    });
  }
  // Details of the last few hours are enough; batches and their genealogy cover the whole day.
  engine.flow.logFrom = HISTORY_MIN - FLOW_RETAIN_MIN / 2;
  engine.runFor(HISTORY_MIN);
  engine.flow.logFrom = 0;
  seedMaintenance(engine);
  return engine;
}

export class Runtime {
  engine: SimulationEngine = SimulationEngine.create();
  running = true;
  speed = 1;
  private timer: NodeJS.Timeout | null = null;
  private loops = 0;
  private writes: Promise<void> = Promise.resolve();
  private listeners = new Set<(message: string) => void>();

  constructor(
    readonly db: Db,
    private readonly log: (message: string, error?: unknown) => void = () => {},
  ) {}

  async init(): Promise<void> {
    await seedStructure(this.db);
    const saved = await loadSnapshot(this.db);
    const restored = saved ? this.tryRestore(saved) : null;
    if (restored) {
      this.engine = restored;
      restored.setLayout(await this.db.factoryLayout.findMany());
      await reconcile(this.db, restored);
      this.flush();
      await this.writes;
    } else await this.reset();
  }

  /**
   * A snapshot from an older plant definition is discarded rather than half-loaded. One from before batch tracking
   * is kept: the engine turns its stock into batches.
   */
  private tryRestore(json: string): SimulationEngine | null {
    try {
      const state = JSON.parse(json) as EngineState;
      const ids = Object.keys(state.machines).sort().join();
      if (
        state.version !== 1 ||
        ids !==
          MACHINES.map((m) => m.id)
            .sort()
            .join()
      )
        return null;
      return SimulationEngine.fromState(state);
    } catch {
      return null;
    }
  }

  async reset(): Promise<void> {
    const engine = createWarmEngine(undefined, await this.db.factoryLayout.findMany());
    await this.enqueue(async () => {
      await clearSimulation(this.db);
      this.engine = engine;
      await persistEvents(this.db, engine.drainEvents());
      await saveSnapshot(this.db, engine);
    });
    this.broadcast('snapshot');
  }

  start(): void {
    this.timer ??= setInterval(() => this.loop(), LOOP_MS);
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.flush();
    await this.enqueue(() => saveSnapshot(this.db, this.engine));
  }

  private loop(): void {
    this.loops++;
    if (this.running) {
      for (let i = 0; i < this.speed; i++) this.engine.step();
      this.flush();
      if (this.loops % SNAPSHOT_EVERY === 0) void this.enqueue(() => saveSnapshot(this.db, this.engine));
      if (this.loops % PRUNE_EVERY === 0) void this.enqueue(() => pruneHistory(this.db, this.engine.state.t));
    }
    this.broadcast('tick');
  }

  /** Call after any command so that clients and the database see it immediately. */
  async commit(): Promise<void> {
    this.flush();
    await this.enqueue(() => saveSnapshot(this.db, this.engine));
    this.broadcast('tick');
  }

  private flush(): void {
    const events = this.engine.drainEvents();
    const empty = newEvents();
    const hasWork = (Object.keys(empty) as (keyof typeof empty)[]).some((k) => {
      const v = events[k];
      return v instanceof Map ? v.size > 0 : v.length > 0;
    });
    if (hasWork) void this.enqueue(() => persistEvents(this.db, events));
  }

  /** Database writes run strictly in order. A failed write is logged and does not block later ones. */
  private enqueue(job: () => Promise<void>): Promise<void> {
    const run = this.writes.then(job);
    this.writes = run.catch((error: unknown) => this.log('database write failed', error));
    return run.catch(() => undefined);
  }

  subscribe(send: (message: string) => void): () => void {
    this.listeners.add(send);
    send(this.message('snapshot'));
    return () => this.listeners.delete(send);
  }

  private message(type: ServerMessage['type']): string {
    const data = this.engine.live(
      { running: this.running, speed: this.speed },
      type === 'snapshot' ? 180 : 3,
    );
    return JSON.stringify({ type, data } satisfies ServerMessage);
  }

  broadcast(type: ServerMessage['type']): void {
    if (this.listeners.size > 0) {
      const message = this.message(type);
      for (const send of this.listeners) send(message);
    }
    this.engine.flow.fleet.clearTrails();
  }
}

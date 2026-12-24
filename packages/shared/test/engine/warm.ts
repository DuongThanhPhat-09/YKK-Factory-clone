import { type MachinePlacement, MACHINES, PROFILES } from '../../src/index';
import { SimulationEngine } from '../../src/engine/engine';
import { DAY_MIN } from '../../src/engine/state';

const HISTORY_MIN = DAY_MIN;
const LOGGED_MIN = 240;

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
  engine.flow.logFrom = HISTORY_MIN - LOGGED_MIN;
  engine.runFor(HISTORY_MIN);
  engine.flow.logFrom = 0;
  seedMaintenance(engine);
  return engine;
}

/** The same, with every machine working or waiting for work, so that a test starts from a plant in order. */
export function createSettledEngine(): SimulationEngine {
  const engine = createWarmEngine();
  for (const m of MACHINES)
    if (!['RUNNING', 'IDLE'].includes(engine.machine(m.id).status)) engine.recoverMachine(m.id);
  engine.drainEvents();
  return engine;
}

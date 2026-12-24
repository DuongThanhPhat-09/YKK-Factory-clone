/**
 * The visual simulation: the same factory, run for being looked at. Machines do not break down, every stage keeps step
 * with the others, and the stores stay around a level that slowly rises and falls. Nothing is made, moved or taken away
 * in any other way than in the full simulation: only the pace and the rules for ordering and shipping differ.
 *
 * The levels are fictional targets for a lively picture. They are not inventory levels of any real factory.
 */
import { MACHINES, PRODUCTS, PROFILES, type StageDef, STAGES, WAREHOUSES } from '../index';

/** Demo pacing: defects arrive a little more often than the profile values. */
export const DEFECT_SCALE = 1.7;

interface Level {
  /** Pallets aimed for, on average. */
  pallets: number;
  /** Share by which the aim rises and falls, over this many minutes, and where in that wave it starts. */
  swing: number;
  period: number;
  phase: number;
}
const level = (pallets: number, swing: number, period: number, phase: number): Level => ({
  pallets,
  swing,
  period,
  phase,
});

/** WH1 has 120 places, WH2 80 and WH3 120: aims of 63 %, 65 % and 70 %. Edit freely. */
export const SHOW_LEVELS: Readonly<Record<string, Level>> = {
  'raw-yarn': level(16, 0.12, 420, 0),
  'raw-mono': level(10, 0.12, 530, 1.4),
  'raw-pom': level(10, 0.12, 610, 2.9),
  'raw-wire': level(14, 0.12, 470, 4.1),
  'raw-zinc': level(14, 0.12, 380, 5.2),
  slider: level(12, 0.12, 340, 0.7),
  tape: level(18, 0.14, 360, 0.4),
  'chain-coil': level(14, 0.14, 300, 1.9),
  'chain-plastic': level(10, 0.14, 410, 3.3),
  'chain-metal': level(10, 0.14, 350, 4.8),
  'fg-coil': level(36, 0.12, 400, 0.2),
  'fg-plastic': level(25, 0.12, 330, 2.3),
  'fg-metal': level(23, 0.12, 460, 4.3),
};
/** A store takes in no more of an item than this many times its aim. */
const LIMIT = 1.35;

const levelOf = (itemId: string): Level => {
  const l = SHOW_LEVELS[itemId];
  if (!l) throw new Error(`No level for ${itemId}`);
  return l;
};
/** Pallets aimed for now. */
export function showTarget(itemId: string, t: number): number {
  const l = levelOf(itemId);
  return l.pallets * (1 + l.swing * Math.sin((2 * Math.PI * t) / l.period + l.phase));
}
export const showLimit = (itemId: string): number => Math.ceil(levelOf(itemId).pallets * LIMIT);
export const showStart = (itemId: string): number => Math.round(showTarget(itemId, 0));

/** Zippers a minute that every stage keeps up with, a little below what the slowest could do. */
const TAKT = 235;
/** How strongly, and how far, a stage speeds up or slows down when the stock it fills is off its aim. */
const GAIN = 0.9;
const SLOWEST = 0.75;
const FASTEST = 1.2;

/** The stored item that a stage works for. */
const FEEDS: readonly (readonly [prefix: string, itemId: string])[] = [
  ['wvg-', 'tape'],
  ['dye-', 'tape'],
  ['col-', 'chain-coil'],
  ['vis-', 'chain-plastic'],
  ['met-', 'chain-metal'],
  ['sld-', 'slider'],
];
export const fedItem = (stageId: string): string | null =>
  FEEDS.find(([p]) => stageId.startsWith(p))?.[1] ?? null;

/** Share of its ideal speed at which each stage makes TAKT zippers a minute, or what they are made of. */
const PACE: ReadonlyMap<string, number> = (() => {
  const need: Record<string, number> = Object.fromEntries(PRODUCTS.map((p) => [`fg-${p.id}`, p.mix]));
  // Stored goods come out of storage as they went in.
  const before: Record<string, string> = {};
  for (const w of WAREHOUSES)
    for (const i of w.items)
      if (i.source.kind === 'buffer' && i.sink.kind === 'buffer') before[i.sink.buffer] = i.source.buffer;
  const out = new Map<string, number>();
  // Listed from the last stage to the first, so what a stage has to make is known when its turn comes.
  for (const s of STAGES) {
    const machines = MACHINES.filter((m) => m.stageId === s.id);
    // What is rejected has to be made as well.
    const reject = machines[0] ? PROFILES[machines[0].type].defectRate * DEFECT_SCALE : 0;
    let per = 0;
    for (const r of s.recipes) {
      const n = (need[r.output] ?? 0) / (1 - reject);
      per += n;
      for (const i of r.inputs) {
        const b = before[i.buffer] ?? i.buffer;
        need[b] = (need[b] ?? 0) + n * i.perUnit;
      }
    }
    const ideal = machines.reduce((n, m) => n + m.idealRate, 0);
    out.set(s.id, (TAKT * per) / ideal);
  }
  return out;
})();
export const showPace = (stageId: string): number => PACE.get(stageId) ?? 1;

/** Share of its ideal speed at which a stage works, with `have` pallets of what it feeds in stock. */
export function showRate(stage: StageDef, have: number | null, t: number): number {
  const item = fedItem(stage.id);
  if (item === null || have === null) return Math.min(1, showPace(stage.id));
  const aim = showTarget(item, t);
  const k = Math.min(FASTEST, Math.max(SLOWEST, 1 + (GAIN * (aim - have)) / aim));
  return Math.min(1, showPace(stage.id) * k);
}

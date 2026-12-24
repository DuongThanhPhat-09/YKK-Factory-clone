import { beforeAll, describe, expect, it } from 'vitest';
import { SimulationEngine } from '../../src/engine/engine';
import { createSettledEngine } from './warm';

let warm: SimulationEngine;
beforeAll(() => {
  warm = createSettledEngine();
});
const fresh = () => warm.clone();

describe('determinism', () => {
  it('produces identical state for the same seed', () => {
    const a = SimulationEngine.create(7);
    const b = SimulationEngine.create(7);
    a.runFor(600);
    b.runFor(600);
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
  });
  it('differs for another seed', () => {
    const a = SimulationEngine.create(7);
    const b = SimulationEngine.create(8);
    a.runFor(600);
    b.runFor(600);
    expect(JSON.stringify(a.state.machines)).not.toBe(JSON.stringify(b.state.machines));
  });
  it('resumes exactly from a serialised snapshot', () => {
    const a = fresh();
    const b = SimulationEngine.fromState(JSON.parse(JSON.stringify(a.state)));
    a.runFor(120);
    b.runFor(120);
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
  });
});

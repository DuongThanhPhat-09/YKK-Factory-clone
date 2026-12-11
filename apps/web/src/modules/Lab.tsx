import {
  departmentById,
  type ScenarioDef,
  type ScenarioResult,
  type ScenarioResultSide,
  SCENARIOS,
} from '@twin/shared';
import { Box, GitCompareArrows, Square } from 'lucide-react';
import { useState } from 'react';
import { api, command } from '../api';
import { SERIES, TimeChart } from '../components/charts';
import { Button, Card, duration, num, Page, pct } from '../components/ui';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';

type Params = Record<string, number | string>;
const defaults = (s: ScenarioDef): Params => Object.fromEntries(s.params.map((p) => [p.key, p.default]));

const ROWS: {
  label: string;
  get: (s: ScenarioResultSide) => number;
  format: (v: number) => string;
  better: 'up' | 'down';
}[] = [
  { label: 'Packed', get: (s) => s.packed, format: (v) => num(v), better: 'up' },
  { label: 'Shipped', get: (s) => s.shipped, format: (v) => num(v), better: 'up' },
  { label: 'Backlog', get: (s) => s.backlog, format: (v) => num(v), better: 'down' },
  { label: 'OEE', get: (s) => s.oee, format: (v) => pct(v), better: 'up' },
  { label: 'Availability', get: (s) => s.availability, format: (v) => pct(v), better: 'up' },
  { label: 'Quality', get: (s) => s.quality, format: (v) => pct(v, 2), better: 'up' },
  { label: 'Fault time', get: (s) => s.downtimeMin, format: duration, better: 'down' },
  { label: 'Energy', get: (s) => s.energyKwh, format: (v) => `${num(v)} kWh`, better: 'down' },
  { label: 'Alarms', get: (s) => s.alarms, format: (v) => num(v), better: 'down' },
];

function Delta({ base, value, better }: { base: number; value: number; better: 'up' | 'down' }) {
  const d = value - base;
  if (Math.abs(d) < Math.max(1e-6, Math.abs(base) * 0.0005))
    return <span className="text-ink-3">no change</span>;
  const good = d > 0 === (better === 'up');
  return (
    <span className={good ? 'text-emerald-400' : 'text-red-400'}>
      {d > 0 ? '▲' : '▼'} {Math.abs(base) > 1e-9 ? pct(Math.abs(d / base)) : num(Math.abs(d))}
    </span>
  );
}

function Results({ r }: { r: ScenarioResult }) {
  const series = r.baseline.series.map((p, i) => ({
    t: p.t,
    baseline: p.packed,
    scenario: r.scenario.series[i]?.packed ?? 0,
  }));
}

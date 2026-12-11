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
  return (
    <>
      <Card title="Output, pcs/min">
        <TimeChart
          data={series}
          series={[
            { key: 'baseline', name: 'Baseline', color: SERIES[0] },
            { key: 'scenario', name: 'Scenario', color: SERIES[1] },
          ]}
          height={230}
          time={(v) => `+${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`}
        />
        {Math.abs(r.scenario.packed - r.baseline.packed) < r.baseline.packed * 0.005 && (
          <p className="mt-2 text-xs text-ink-2">No effect on packing yet</p>
        )}
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Result" hint="Both runs use the same random events.">
          <table className="tnum w-full text-right text-xs">
            <thead className="text-ink-3">
              <tr>
                <th className="py-1.5 text-left font-medium">Metric</th>
                <th className="font-medium">Baseline</th>
                <th className="font-medium">Scenario</th>
                <th className="font-medium">Change</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((x) => (
                <tr key={x.label} className="border-t border-line/60">
                  <td className="py-1.5 text-left text-ink-2">{x.label}</td>
                  <td>{x.format(x.get(r.baseline))}</td>
                  <td className="font-semibold">{x.format(x.get(r.scenario))}</td>
                  <td>
                    <Delta base={x.get(r.baseline)} value={x.get(r.scenario)} better={x.better} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="Department output">
          <table className="tnum w-full text-right text-xs">
            <thead className="text-ink-3">
              <tr>
                <th className="py-1.5 text-left font-medium">Department</th>
                <th className="font-medium">Baseline</th>
                <th className="font-medium">Scenario</th>
                <th className="font-medium">Change</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(r.baseline.departments).map(([id, base]) => {
                const d = departmentById.get(id)!;
                return (
                  <tr key={id} className="border-t border-line/60">
                    <td className="py-1.5 text-left text-ink-2">{d.name}</td>
                    <td>
                      {num(base)} {d.unit}
                    </td>
                    <td className="font-semibold">{num(r.scenario.departments[id] ?? 0)}</td>
                    <td>
                      <Delta base={base} value={r.scenario.departments[id] ?? 0} better="up" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      </div>
    </>
  );
}

export default function Lab() {
  const [id, setId] = useState(SCENARIOS[0]!.id);
  const [params, setParams] = useState<Record<string, Params>>({});
  const [results, setResults] = useState<Record<string, ScenarioResult>>({});
  const [busy, setBusy] = useState(false);
  const active = useLive((s) => s.live?.scenario ?? null);
  const now = useLive((s) => s.live?.t ?? 0);
  const selectDepartment = useUi((s) => s.selectDepartment);
  const def = SCENARIOS.find((s) => s.id === id)!;
  const p = params[id] ?? defaults(def);
  const set = (key: string, v: number | string) => setParams({ ...params, [id]: { ...p, [key]: v } });

  const compare = async () => {
    setBusy(true);
    await command(async () => {
      const r = await api<ScenarioResult>(`/scenarios/${id}/compare`, {
        method: 'POST',
        body: { params: p },
      });
      setResults((x) => ({ ...x, [id]: r }));
    });
    setBusy(false);
  };
  const apply = async () => {
    if (
      await command(
        () => api(`/scenarios/${id}/apply`, { method: 'POST', body: { params: p } }),
        `${def.name} is running live`,
      )
    )
      selectDepartment(def.departmentId);
  };
}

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

  return (
    <Page title="Simulation Lab">
      {active && (
        <div className="mb-4 flex items-center gap-3 rounded-lg border border-warn/40 bg-warn/10 px-4 py-2.5 text-sm">
          <span className="flex-1">
            <b>{active.name}</b> · {duration(Math.max(0, active.endsAt - now))} left
          </span>
          <Button
            variant="warn"
            onClick={() =>
              void command(() => api('/scenarios/active', { method: 'DELETE' }), 'Scenario cleared')
            }
          >
            <Square size={13} aria-hidden /> Stop
          </Button>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <ul className="space-y-1.5">
          {SCENARIOS.map((s) => (
            <li key={s.id}>
              <button
                aria-pressed={id === s.id}
                title={s.description}
                onClick={() => setId(s.id)}
                className={`w-full rounded-lg border p-3 text-left ${id === s.id ? 'border-accent bg-accent/10' : 'border-line bg-panel hover:border-ink-3'}`}
              >
                <div className="text-sm font-semibold">{s.name}</div>
              </button>
            </li>
          ))}
        </ul>
        <div className="space-y-4">
          <Card title={def.name} hint={def.description}>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {def.params.map((x) =>
                x.kind === 'select' ? (
                  <label key={x.key} className="text-xs text-ink-2">
                    {x.label}
                    <select
                      className="field mt-1.5 block w-full"
                      value={String(p[x.key])}
                      onChange={(e) => set(x.key, e.target.value)}
                    >
                      {x.options!.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label key={x.key} className="text-xs text-ink-2">
                    <span className="flex justify-between">
                      <span>{x.label}</span>
                      <b className="tnum text-ink">
                        {p[x.key]} {x.unit}
                      </b>
                    </span>
                    <input
                      type="range"
                      className="mt-2 w-full accent-[#00d4ff]"
                      min={x.min}
                      max={x.max}
                      step={x.step}
                      value={Number(p[x.key])}
                      onChange={(e) => set(x.key, e.target.valueAsNumber)}
                    />
                  </label>
                ),
              )}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="primary" disabled={busy} onClick={() => void compare()}>
                <GitCompareArrows size={14} /> {busy ? 'Simulating…' : 'Compare'}
              </Button>
              <Button variant="warn" onClick={() => void apply()}>
                <Box size={14} aria-hidden /> Run live
              </Button>
            </div>
          </Card>
          {results[id] ? (
            <Results r={results[id]} />
          ) : (
            <Card>
              <p className="py-8 text-center text-sm text-ink-3">No result yet</p>
            </Card>
          )}
        </div>
      </div>
    </Page>
  );
}

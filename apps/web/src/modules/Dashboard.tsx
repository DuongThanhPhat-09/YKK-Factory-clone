import {
  type AnalyticsDto,
  BUILDINGS,
  DEPARTMENTS,
  LINES,
  MACHINE_STATUSES,
  MACHINES,
  STATUS_COLORS,
} from '@twin/shared';
import { Box, ChartLine, Table2 } from 'lucide-react';
import { useState } from 'react';
import { useResource } from '../api';
import { BarList, TimeChart } from '../components/charts';
import {
  Button,
  Card,
  compact,
  duration,
  num,
  oeeTone,
  Page,
  pct,
  Segments,
  Stat,
  STATUS,
  StatusIcon,
} from '../components/ui';
import { useUi } from '../store/ui';

const RANGES = [
  { id: 60, label: '1 h' },
  { id: 240, label: '4 h' },
  { id: 480, label: '8 h' },
  { id: 1440, label: '24 h' },
];

function ScopeSelect() {
  const scope = useUi((s) => s.dashboardScope);
  const open = useUi((s) => s.openDashboard);
  return (
    <select
      aria-label="Dashboard scope"
      className="field text-sm"
      value={`${scope.type}:${scope.id}`}
      onChange={(e) => {
        const [type, id] = e.target.value.split(':') as [string, string];
        open(type, id);
      }}
    >
      <option value="site:site">Entire factory</option>
      <optgroup label="Buildings">
        {BUILDINGS.map((b) => (
          <option key={b.id} value={`building:${b.id}`}>
            {b.name}
          </option>
        ))}
      </optgroup>
      <optgroup label="Departments">
        {DEPARTMENTS.map((d) => (
          <option key={d.id} value={`department:${d.id}`}>
            {d.name}
          </option>
        ))}
      </optgroup>
      <optgroup label="Production lines">
        {LINES.map((l) => (
          <option key={l.id} value={`line:${l.id}`}>
            {l.name}
          </option>
        ))}
      </optgroup>
      <optgroup label="Machines">
        {MACHINES.map((m) => (
          <option key={m.id} value={`machine:${m.id}`}>
            {m.id} {m.name}
          </option>
        ))}
      </optgroup>
    </select>
  );
}

/** Machine status as one segmented bar plus a labelled legend: never colour alone. */
function StatusDistribution({ counts }: { counts: AnalyticsDto['statusCounts'] }) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const present = MACHINE_STATUSES.filter((s) => counts[s] > 0);
  return (
    <div>
      <div className="mb-4 flex h-6 gap-0.5 overflow-hidden rounded">
        {present.map((s) => (
          <div
            key={s}
            title={`${STATUS[s].label}: ${counts[s]}`}
            style={{ background: STATUS_COLORS[s], width: `${(counts[s] / total) * 100}%` }}
          />
        ))}
      </div>
      <ul className="space-y-1.5 text-xs">
        {MACHINE_STATUSES.map((s) => (
          <li key={s} className="flex items-center gap-2">
            <StatusIcon status={s} size={13} />
            <span className="text-ink-2">{STATUS[s].label}</span>
            <span className="tnum ml-auto">{counts[s]}</span>
            <span className="tnum w-12 text-right text-ink-3">{pct(counts[s] / Math.max(1, total), 0)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Dashboard() {
  const scope = useUi((s) => s.dashboardScope);
  const ui = useUi();
  const [range, setRange] = useState(240);
  const [table, setTable] = useState(false);
  const { data, error } = useResource<AnalyticsDto>(
    `/analytics?type=${scope.type}&id=${encodeURIComponent(scope.id)}&range=${range}`,
    4000,
  );
  const k = data?.kpis;

  const show3d = () => {
    if (scope.type === 'building') ui.selectBuilding(scope.id as 'F1' | 'F2' | 'F3');
    else if (scope.type === 'department') ui.selectDepartment(scope.id);
    else if (scope.type === 'machine') ui.selectMachine(scope.id);
    else if (scope.type === 'line') ui.selectDepartment(LINES.find((l) => l.id === scope.id)!.departmentId);
    else ui.overview();
  };

  return (
    <Page
      title="KPIs"
      right={
        <div className="flex flex-wrap items-center gap-2">
          <ScopeSelect />
          <Segments label="Time range" value={range} options={RANGES} onPick={setRange} />
          <Button onClick={() => setTable(!table)} aria-pressed={table}>
            {table ? <ChartLine size={14} aria-hidden /> : <Table2 size={14} aria-hidden />}
            {table ? 'Charts' : 'Table'}
          </Button>
          <Button onClick={show3d}>
            <Box size={14} aria-hidden /> 3D
          </Button>
        </div>
      }
    >
      {error && (
        <p className="mb-4 rounded-lg border border-warn/40 bg-warn/10 p-3 text-sm text-amber-300">{error}</p>
      )}
      {!data || !k ? (
        !error && <p className="text-sm text-ink-3">Loading…</p>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Stat
              label="Production"
              value={`${compact(k.output)} ${k.unit}`}
              sub={`${pct(k.achievement, 0)} of target`}
              tone={k.achievement >= 0.9 ? 'ok' : k.achievement >= 0.75 ? 'warn' : 'crit'}
            />
            <Stat label="OEE" value={pct(k.oee)} tone={oeeTone(k.oee)} />
            <Stat label="Availability" value={pct(k.availability)} />
            <Stat label="Performance" value={pct(k.performance)} />
            <Stat label="Quality" value={pct(k.quality)} sub={`${pct(k.defectRate, 2)} defects`} />
            <Stat label="Downtime" value={duration(k.downtimeMin)} />
          </div>

          {table ? (
            <Card title={`Output in ${k.unit}`}>
              <div className="overflow-x-auto">
                <table className="tnum w-full text-right text-xs">
                  <thead className="text-ink-3">
                    <tr>
                      {[
                        'Time',
                        'Output',
                        'Target',
                        'OEE',
                        'Availability',
                        'Performance',
                        'Quality',
                        'Defects',
                        'Energy kWh',
                      ].map((h) => (
                        <th key={h} className="py-1.5 pl-3 font-medium first:pl-0 first:text-left">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.series.map((p) => (
                      <tr key={p.t} className="border-t border-line/60">
                        <td className="py-1 text-left">
                          {new Date(Date.UTC(2026, 0, 5, 6) + p.t * 60000).toISOString().slice(11, 16)}
                        </td>
                        <td>{num(p.output)}</td>
                        <td>{num(p.target)}</td>
                        <td>{pct(p.oee)}</td>
                        <td>{pct(p.availability)}</td>
                        <td>{pct(p.performance)}</td>
                        <td>{pct(p.quality)}</td>
                        <td>{pct(p.defectRate, 2)}</td>
                        <td>{num(p.energy, 1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
              <Card title={`Production, ${k.unit}`} className="xl:col-span-2">
                <TimeChart
                  data={data.series}
                  series={[
                    { key: 'output', name: 'Output' },
                    { key: 'target', name: 'Target', color: '#7486a2', dashed: true },
                  ]}
                  area
                  height={220}
                  format={compact}
                />
              </Card>
              <Card title="Machines">
                <StatusDistribution counts={data.statusCounts} />
              </Card>
              <Card title="OEE" hint="Availability × performance × quality">
                <TimeChart
                  data={data.series}
                  series={[{ key: 'oee', name: 'OEE' }]}
                  domain={[0, 1]}
                  format={(v) => pct(v, 0)}
                />
              </Card>
              <Card title="Downtime causes">
                <BarList
                  data={data.downtime.map((d) => ({
                    name: d.category,
                    value: d.minutes,
                    note: `${d.events} event${d.events === 1 ? '' : 's'}`,
                  }))}
                  unit=" min"
                  format={(v) => num(v)}
                />
              </Card>
              <Card title="Target reached" hint="Output as a share of the target">
                <BarList
                  data={data.byDepartment
                    .filter((d) => d.unit !== 'mov')
                    .map((d) => ({
                      name: d.name,
                      value: d.achievement * 100,
                      note: `${num(d.output)} of ${num(d.target)} ${d.unit}`,
                    }))}
                  unit="%"
                  format={(v) => num(v)}
                  reference={100}
                />
              </Card>
              <Card title="Energy, kWh">
                <TimeChart
                  data={data.series}
                  series={[{ key: 'energy', name: 'Energy' }]}
                  area
                  format={(v) => num(v)}
                />
              </Card>
              <Card title="Defects">
                <TimeChart
                  data={data.series}
                  series={[{ key: 'defectRate', name: 'Defect rate' }]}
                  format={(v) => pct(v)}
                />
              </Card>
              <Card title="OEE factors">
                <BarList
                  data={[
                    { name: 'Availability', value: k.availability * 100 },
                    { name: 'Performance', value: k.performance * 100 },
                    { name: 'Quality', value: k.quality * 100 },
                  ]}
                  max={100}
                  unit="%"
                  format={(v) => num(v, 1)}
                />
              </Card>
            </div>
          )}
        </>
      )}
    </Page>
  );
}

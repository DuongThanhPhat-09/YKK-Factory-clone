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
}

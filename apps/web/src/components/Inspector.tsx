import {
  type BuildingId,
  buildingById,
  departmentById,
  formatSimTime,
  type KpiSet,
  LINES,
  type MachineDetailDto,
  type MachineLive,
  type MachineStatus,
  machineById,
  materialById,
  PROFILES,
  warehouseById,
} from '@twin/shared';
import {
  Activity,
  BarChart3,
  CalendarClock,
  CircleAlert,
  Flame,
  History,
  LayoutGrid,
  RotateCw,
  TriangleAlert,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import { api, command, useResource } from '../api';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';
import { BatchChip, FLOW_STATE } from './batch';
import { TimeChart } from './charts';
import {
  Button,
  duration,
  Empty,
  Meter,
  num,
  oeeTone,
  pct,
  rate,
  SeverityBadge,
  Stat,
  StatusBadge,
} from './ui';

// ------------------------------------------------------------------ machine

const TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'sensors', label: 'Sensors', icon: Activity },
  { id: 'production', label: 'Production', icon: BarChart3 },
  { id: 'alarms', label: 'Alarms', icon: CircleAlert },
  { id: 'maintenance', label: 'Maintenance', icon: Wrench },
  { id: 'history', label: 'History', icon: History },
] as const;
type Tab = (typeof TABS)[number]['id'];
const word = (s: string) => (s[0] + s.slice(1).toLowerCase()).replace('_', ' ');

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-line/60 py-1.5 text-xs last:border-0">
      <span className="text-ink-3">{k}</span>
      <span className="tnum text-right text-ink">{v}</span>
    </div>
  );
}

function Gauge({
  label,
  value,
  unit,
  warn,
  digits = 1,
}: {
  label: string;
  value: number;
  unit: string;
  warn: number;
  digits?: number;
}) {
  const high = value >= warn;
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-xs">
        <span className="text-ink-3">{label}</span>
        <span className={`tnum font-semibold ${high ? 'text-amber-400' : 'text-ink'}`}>
          {num(value, digits)} {unit}{' '}
          {high && <TriangleAlert size={12} className="inline" aria-label="High" />}
        </span>
      </div>
      <Meter value={value / (warn * 1.25)} color={high ? '#f59e0b' : '#338ced'} label={label} />
      <div className="tnum mt-0.5 text-right text-[10px] text-ink-3">
        Limit {warn} {unit}
      </div>
    </div>
  );
}

function Actions({ id, live }: { id: string; live: MachineLive }) {
  const [busy, setBusy] = useState(false);
  const act = async (action: string, message: string) => {
    setBusy(true);
    await command(() => api(`/machines/${id}/actions`, { method: 'POST', body: { action } }), message);
    setBusy(false);
  };
  const schedule = async () => {
    setBusy(true);
    const t = useLive.getState().live?.t ?? 0;
    await command(
      () =>
        api('/maintenance', {
          method: 'POST',
          body: {
            machineId: id,
            title: 'Requested service',
            type: 'PREVENTIVE',
            dueMinute: t + 5,
            durationMin: 10,
            autoStart: true,
            notes: '',
          },
        }),
      'Service in 5 min',
    );
    setBusy(false);
  };
  const healthy = live.status === 'RUNNING' || live.status === 'IDLE';
}

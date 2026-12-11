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
  return (
    <div role="group" aria-label="Simulate" className="grid grid-cols-4 gap-1.5 border-t border-line p-2.5">
      <Button
        variant="danger"
        className="!px-1"
        title="Simulate a failure"
        disabled={busy || live.status === 'FAULT' || live.status === 'MAINTENANCE'}
        onClick={() => void act('fail', `${id} failed`)}
      >
        <Flame size={14} aria-hidden /> Fail
      </Button>
      <Button
        variant="warn"
        className="!px-1"
        title="Simulate a warning"
        disabled={busy || !healthy}
        onClick={() => void act('warn', `${id} warning`)}
      >
        <TriangleAlert size={14} aria-hidden /> Warn
      </Button>
      <Button
        className="!px-1"
        title="Service in 5 minutes"
        disabled={busy || live.status === 'MAINTENANCE'}
        onClick={() => void schedule()}
      >
        <CalendarClock size={14} aria-hidden /> Service
      </Button>
      <Button
        variant="ok"
        className="!px-1"
        title="Recover the machine"
        disabled={busy || healthy}
        onClick={() => void act('recover', `${id} recovered`)}
      >
        <RotateCw size={14} aria-hidden /> Recover
      </Button>
    </div>
  );
}

/** What the machine is making, what goes in, and what waits. */
function MaterialSection({ id }: { id: string }) {
  const q = useLive((s) => s.live?.flow.machines[id]);
  const batches = useLive((s) => s.live?.flow.batches);
  if (!q) return null;
  const { job } = q;
  return (
    <section className="rounded-lg border border-line bg-panel-2/40 p-2">
      <div className="mb-1 flex justify-between text-xs">
        <b>Material</b>
        <span className="text-ink-2">{FLOW_STATE[q.state]}</span>
      </div>
      {job && (
        <>
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-ink-3">
              {num(job.quantity)} {materialById.get(job.material)!.unit}
            </span>
            <span className="tnum">{pct(job.progress, 0)}</span>
          </div>
          <Meter value={job.progress} color="#22d3ee" label="Job progress" />
          <Row k="Output" v={<BatchChip id={job.batchId} material={job.material} />} />
          {job.inputs.map((i) => (
            <Row
              key={i.batchId}
              k={`Input, ${num(i.quantity, i.unit === 'kg' ? 1 : 0)} ${i.unit}`}
              v={<BatchChip id={i.batchId} material={i.material} />}
            />
          ))}
        </>
      )}
      <Row k="Queue" v={`${q.length} / ${q.capacity}${q.coverMin > 0 ? ` · ${duration(q.coverMin)}` : ''}`} />
      {q.waiting.length > 0 && (
        <div className="mt-1 text-xs">
          <div className="mb-1 text-ink-3">Waiting ({q.waiting.length})</div>
          <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
            {q.waiting.map((b) => {
              const batch = batches?.find((x) => x.id === b);
              return <BatchChip key={b} id={b} material={batch?.material} />;
            })}
          </div>
        </div>
      )}
    </section>
  );
}

/** Everything about a machine. */
export function MachineDetails({ id }: { id: string }) {
  const def = machineById.get(id)!;
  const live = useLive((s) => s.live?.machines[id]);
  const now = useLive((s) => s.live?.t ?? 0);
  const [tab, setTab] = useState<Tab>('overview');
  const { data, error } = useResource<MachineDetailDto>(`/machines/${id}`, 2500);
  if (!live) return null;
  const p = PROFILES[def.type];
  const storage = def.type === 'asrs';
}

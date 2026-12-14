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

  return (
    <>
      <div role="tablist" className="flex border-b border-line px-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`flex flex-1 flex-col items-center gap-0.5 border-b-2 px-0.5 py-1.5 text-[10px] ${tab === t.id ? 'border-accent text-accent' : 'border-transparent text-ink-3 hover:text-ink'}`}
          >
            <t.icon size={14} />
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {error && <p className="rounded bg-warn/10 p-2 text-xs text-amber-300">{error}</p>}
        {tab === 'overview' && (
          <>
            <div>
              {(
                [
                  ['Availability', live.availability],
                  ['Performance', live.performance],
                  ['Quality', live.quality],
                  ['Health', live.health / 100],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="mb-2">
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-ink-3">{k}</span>
                    <span className="tnum">{pct(v)}</span>
                  </div>
                  <Meter value={v} label={k} />
                </div>
              ))}
            </div>
            {live.batch !== null && (
              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-ink-3">Progress</span>
                  <span className="tnum">{pct(live.batch, 0)}</span>
                </div>
                <Meter value={live.batch} color="#e24d8b" label="Batch progress" />
              </div>
            )}
            <MaterialSection id={id} />
            <div>
              <Row k="Line" v={LINES.find((l) => l.id === def.lineId)!.name} />
              <Row k="Target" v={`${num(def.targetRate, def.targetRate < 10 ? 2 : 0)} ${def.unit}/min`} />
              <Row k="Good today" v={`${num(live.goodToday)} ${def.unit}`} />
              <Row k="Rejected today" v={`${num(live.totalToday - live.goodToday)} ${def.unit}`} />
              <Row k="Downtime today" v={duration(live.downtimeToday)} />
              <Row k="Power" v={`${num(live.power, 1)} kW`} />
              <Row
                k="Last service"
                v={
                  duration(Math.max(0, now - live.lastMaintenance)).replace(/^(\d+) h.*$/, (_, h: string) =>
                    Number(h) >= 48 ? `${Math.round(Number(h) / 24)} days` : `${h} h`,
                  ) + ' ago'
                }
              />
            </div>
          </>
        )}
        {tab === 'sensors' && (
          <>
            <Gauge label="Temperature" value={live.temperature} unit="°C" warn={p.warnTemp} />
            <Gauge label="Vibration" value={live.vibration} unit="mm/s" warn={p.warnVib} digits={2} />
            <div className="text-xs font-semibold">Temperature, °C</div>
            <TimeChart
              data={data?.sensors ?? []}
              series={[{ key: 'temperature', name: 'Temperature' }]}
              height={130}
              domain={['auto', 'auto']}
              format={(v) => num(v, 0)}
            />
            <div className="text-xs font-semibold">Vibration, mm/s</div>
            <TimeChart
              data={data?.sensors ?? []}
              series={[{ key: 'vibration', name: 'Vibration' }]}
              height={130}
              format={(v) => num(v, 1)}
            />
            <div className="text-xs font-semibold">Power, kW</div>
            <TimeChart
              data={data?.sensors ?? []}
              series={[{ key: 'power', name: 'Power' }]}
              height={130}
              format={(v) => num(v, 0)}
              area
            />
          </>
        )}
        {tab === 'production' && (
          <>
            <div className="text-xs font-semibold">Output, {def.unit}</div>
            <TimeChart
              data={data?.production ?? []}
              series={[{ key: 'good', name: 'Good output' }]}
              height={150}
              area
              format={(v) => num(v, v < 10 ? 1 : 0)}
            />
            <div className="text-xs font-semibold">{storage ? 'Utilization' : 'OEE'}</div>
            <TimeChart
              data={data?.production ?? []}
              series={[{ key: 'oee', name: storage ? 'Utilization' : 'OEE' }]}
              height={150}
              domain={[0, 1]}
              format={(v) => pct(v, 0)}
            />
            <Row k="Total today" v={`${num(live.totalToday)} ${def.unit}`} />
            <Row k="Energy today" v={`${num(live.energyToday, 1)} kWh`} />
          </>
        )}
        {tab === 'alarms' &&
          (data?.alarms.length ? (
            data.alarms.map((a) => (
              <div key={a.id} className="rounded-lg border border-line bg-panel-2/60 p-2 text-xs">
                <div className="mb-1 flex items-center justify-between">
                  <SeverityBadge severity={a.severity} />
                  <span className="text-[10px] text-ink-3">{word(a.status)}</span>
                </div>
                <p>{a.description}</p>
                <div className="tnum mt-1 text-[10px] text-ink-3">
                  {formatSimTime(a.simMinute)}
                  {a.resolvedAt !== null && `, resolved after ${duration(a.resolvedAt - a.simMinute)}`}
                </div>
              </div>
            ))
          ) : (
            <Empty>No alarms</Empty>
          ))}
        {tab === 'maintenance' &&
          (data?.maintenance.length ? (
            data.maintenance.map((t) => (
              <div key={t.id} className="rounded-lg border border-line bg-panel-2/60 p-2 text-xs">
                <div className="flex justify-between">
                  <b>{t.title}</b>
                  <span className="text-[10px] text-ink-3">
                    {t.status === 'SCHEDULED' && t.dueMinute < now ? 'Overdue' : word(t.status)}
                  </span>
                </div>
                <div className="tnum text-[11px] text-ink-3">
                  {word(t.type)} · {formatSimTime(t.dueMinute)} · {t.durationMin} min
                </div>
                {t.notes && <p className="mt-1 text-ink-2">{t.notes}</p>}
              </div>
            ))
          ) : (
            <Empty>No tasks</Empty>
          ))}
        {tab === 'history' && (
          <>
            <div className="text-xs font-semibold">Downtime</div>
            {data?.downtime.length ? (
              data.downtime
                .slice(0, 8)
                .map((d) => (
                  <Row
                    key={d.id}
                    k={`${formatSimTime(d.startMinute)} ${d.reason}`}
                    v={d.endMinute === null ? 'ongoing' : duration(d.endMinute - d.startMinute)}
                  />
                ))
            ) : (
              <Empty>None</Empty>
            )}
            <div className="pt-2 text-xs font-semibold">Status</div>
            {data?.states.slice(0, 20).map((x, i) => (
              <Row key={i} k={formatSimTime(x.t)} v={<StatusBadge status={x.status as MachineStatus} />} />
            ))}
          </>
        )}
      </div>
      <Actions id={id} live={live} />
    </>
  );
}

// ------------------------------------------------------------------ KPI panels

function KpiGrid({ k }: { k: KpiSet }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <Stat label="Output / h" value={`${num(k.output)} ${k.unit}`} sub={`of ${num(k.target)}`} />
      <Stat
        label="Achievement"
        value={pct(k.achievement)}
        tone={k.achievement >= 0.9 ? 'ok' : k.achievement >= 0.75 ? 'warn' : 'crit'}
      />
      <Stat
        label="OEE"
        value={pct(k.oee)}
        tone={oeeTone(k.oee)}
        sub={`A ${Math.round(k.availability * 100)} · P ${Math.round(k.performance * 100)} · Q ${Math.round(k.quality * 100)}`}
      />
      <Stat label="Rate" value={rate(k.rate, k.unit)} />
      <Stat label="Downtime" value={duration(k.downtimeMin)} tone={k.downtimeMin > 20 ? 'warn' : undefined} />
      <Stat label="Defect rate" value={pct(k.defectRate, 2)} />
      <Stat label="Energy / h" value={`${num(k.energyKwh)} kWh`} />
    </div>
  );
}

function TrendMini({ title, dept }: { title: string; dept: string | null }) {
  const trend = useLive((s) => s.trend);
  const data = trend.slice(-90).map((p) => ({ t: p.t, v: dept ? (p.dept[dept] ?? 0) : p.packed }));
  return (
    <div>
      <div className="mb-1 text-xs font-semibold">{title}</div>
      <TimeChart
        data={data}
        series={[{ key: 'v', name: 'Output per min' }]}
        height={120}
        area
        format={(v) => num(v)}
      />
    </div>
  );
}

/** Why a store holds little, when it does. The simulation says so; nothing is worked out here. */
export function StockNote({ id }: { id: string }) {
  const note = useLive((s) => s.live?.flow.balance.find((b) => b.departmentId === id)?.stockNote);
  return note ? <p className="mb-3 text-xs text-amber-300">{note}</p> : null;
}

function WarehouseSummary({ id }: { id: string }) {
  const w = useLive((s) => s.live?.warehouses.find((x) => x.id === id));
  const def = warehouseById.get(id)!;
  if (!w) return null;
  return (
    <>
      <StockNote id={id} />
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Stored" value={`${w.occupied} / ${w.total}`} />
        <Stat label="Queue" value={w.queue} tone={w.queue >= 5 ? 'warn' : undefined} />
        <Stat label="In today" value={w.inboundToday} />
        <Stat label="Out today" value={w.outboundToday} />
      </div>
      <div className="space-y-2">
        {def.items.map((item, i) => {
          const x = w.items[i]!;
          return (
            <div key={item.id}>
              <div className="mb-1 flex justify-between text-xs">
                <span className="flex items-center gap-1.5 text-ink-2">
                  <i className="size-2 rounded-sm" style={{ background: item.color }} />
                  {item.name}
                </span>
                <span className="tnum">
                  {num(x.quantity)} {item.unit}
                </span>
              </div>
              <Meter value={x.pallets / item.maxPallets} color={item.color} label={item.name} />
            </div>
          );
        })}
      </div>
    </>
  );
}

const HEADLINE: Record<string, string> = { F1: 'SLD', F2: 'DYE', F3: 'PCK' };

/** Everything about a building or a department. */
export function ScopeDetails({
  building,
  departmentId,
}: {
  building: BuildingId;
  departmentId: string | null;
}) {
  const openDashboard = useUi((s) => s.openDashboard);
  const dept = departmentId ? departmentById.get(departmentId)! : null;
  const b = buildingById.get(building)!;
  const k = useLive((s) => (dept ? s.live?.kpis.departments[dept.id] : s.live?.kpis.buildings[b.id]));
  if (!k) return null;
  const storage = dept && !dept.outputStage;
  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
      <p className="text-xs text-ink-2">{dept?.description ?? b.focus}</p>
      {storage ? <WarehouseSummary id={dept.id} /> : <KpiGrid k={k} />}
      {!storage && <TrendMini title={`Output, ${k.unit}/min`} dept={dept?.id ?? HEADLINE[b.id]!} />}
      <Button
        className="w-full"
        onClick={() => (dept ? openDashboard('department', dept.id) : openDashboard('building', b.id))}
      >
        <BarChart3 size={14} aria-hidden /> Analytics
      </Button>
    </div>
  );
}

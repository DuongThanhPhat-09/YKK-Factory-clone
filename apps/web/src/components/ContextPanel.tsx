import {
  type BuildingId,
  buildingById,
  departmentById,
  doorById,
  doorClearance,
  DOOR_FAULT_IDS,
  DOOR_FAULTS,
  type DoorFault,
  type DoorLive,
  DOORS,
  machineById,
  materialById,
} from '@twin/shared';
import { motion } from 'framer-motion';
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  DoorOpen,
  OctagonAlert,
  RotateCw,
  X,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { api, command } from '../api';
import { useLive } from '../store/live';
import { useTrace } from '../store/trace';
import { type MachinePart, useUi } from '../store/ui';
import { playback } from '../scene/flow/FlowGoods';
import { BatchStatusBadge, quantityOf, showIn3d } from './batch';
import { BatchDetails } from './BatchInspector';
import { MachineDetails, ScopeDetails } from './Inspector';
import { Button, DoorBadge, num, oeeTone, pct, Segments, SEVERITY_COLOR, StatusBadge } from './ui';

const TONE = { ok: 'text-emerald-400', warn: 'text-amber-400', crit: 'text-red-400' } as const;

function Fact({
  label,
  value,
  tone,
}: {
  label: string;
  value: ReactNode;
  tone?: keyof typeof TONE | undefined;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] text-ink-3">{label}</dt>
      <dd className={`tnum truncate text-sm font-semibold ${tone ? TONE[tone] : ''}`}>{value}</dd>
    </div>
  );
}

const Facts = ({ children }: { children: ReactNode }) => (
  <dl className="grid grid-cols-3 gap-2 px-3 pb-2">{children}</dl>
);

/** The frame all selections share: what it is, the essentials, and the rest on request. */
function Frame({
  id,
  name,
  badge,
  facts,
  actions,
  details,
  onClose,
}: {
  id?: string;
  name: string;
  badge?: ReactNode;
  facts: ReactNode;
  actions?: ReactNode;
  details: ReactNode;
  onClose: () => void;
}) {
  const open = useUi((s) => s.details);
  const setDetails = useUi((s) => s.setDetails);
  const icon =
    'grid size-7 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-white/8 hover:text-ink';
  return (
    <motion.aside
      aria-label="Selection"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0, width: open ? 360 : 264 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      data-occluder
      className={`glass pointer-events-auto flex max-h-full max-w-full shrink-0 flex-col overflow-hidden rounded-xl max-md:!w-full ${open ? 'min-h-0 md:h-full' : ''}`}
    >
      <header className="flex items-start gap-1 p-3 pr-2 pb-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold" title={name}>
            {id ?? name}
          </h2>
          {id && <p className="truncate text-[11px] text-ink-2">{name}</p>}
        </div>
        {badge}
        {open && (
          <button className={icon} aria-label="Less" title="Less" onClick={() => setDetails(false)}>
            <ChevronRight size={16} aria-hidden />
          </button>
        )}
        <button className={icon} aria-label="Close" title="Close" onClick={onClose}>
          <X size={16} aria-hidden />
        </button>
      </header>
      {facts}
      {open ? (
        <div className="flex min-h-0 flex-1 flex-col border-t border-line/60">{details}</div>
      ) : (
        <footer className="flex gap-1.5 px-3 pt-1 pb-3">
          {actions}
          <Button className="flex-1" onClick={() => setDetails(true)}>
            <ChevronLeft size={14} aria-hidden /> Details
          </Button>
        </footer>
      )}
    </motion.aside>
  );
}

const PARTS: { id: MachinePart; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'input', label: 'Input' },
  { id: 'process', label: 'Process' },
  { id: 'output', label: 'Output' },
];

function MachineCard({ id }: { id: string }) {
  const def = machineById.get(id)!;
  const live = useLive((s) => s.live?.machines[id]);
  const alarm = useLive((s) => s.live?.alarms.find((a) => a.machineId === id) ?? null);
  const clear = useUi((s) => s.clearMachine);
  const part = useUi((s) => s.machinePart);
  const viewPart = useUi((s) => s.viewMachinePart);
  if (!live) return null;
  const broken = live.status === 'FAULT' || live.status === 'WARNING' || live.status === 'OFFLINE';
  return (
    <Frame
      id={def.id}
      name={def.name}
      badge={<StatusBadge status={live.status} />}
      onClose={clear}
      facts={
        <>
          <Facts>
            <Fact
              label={def.type === 'asrs' ? 'Use' : 'OEE'}
              value={pct(live.oee, 0)}
              tone={def.type === 'asrs' ? undefined : oeeTone(live.oee)}
            />
            <div className="col-span-2">
              <Fact
                label="Rate"
                value={
                  <>
                    {num(live.rate, live.rate < 10 ? 1 : 0)}{' '}
                    <span className="text-[11px] font-normal text-ink-3">{def.unit}/min</span>
                  </>
                }
              />
            </div>
          </Facts>
          <p
            className="flex items-center gap-1.5 truncate px-3 pb-2 text-xs"
            title={alarm?.description ?? undefined}
          >
            <Bell
              size={13}
              aria-hidden
              className="shrink-0 text-ink-3"
              style={alarm ? { color: SEVERITY_COLOR[alarm.severity] } : undefined}
            />
            <span className={`truncate ${alarm ? '' : 'text-ink-3'}`}>
              {alarm?.description ?? live.reason ?? 'No alarm'}
            </span>
          </p>
          {def.type !== 'asrs' && (
            <div className="px-3 pb-2">
              <Segments label="Look at" value={part} options={PARTS} onPick={viewPart} />
            </div>
          )}
        </>
      }
      actions={
        broken && (
          <Button
            variant="ok"
            onClick={() =>
              void command(
                () => api(`/machines/${id}/actions`, { method: 'POST', body: { action: 'recover' } }),
                `${id} recovered`,
              )
            }
          >
            <RotateCw size={14} aria-hidden /> Recover
          </Button>
        )
      }
      details={<MachineDetails key={id} id={id} />}
    />
  );
}

/**
 * A door as it is drawn: its state and opening at the moment the scene shows, which the vehicles around it share. The
 * live message runs a little ahead of what is drawn; the card follows the picture.
 */
function useDrawnDoor(i: number, live: Pick<DoorLive, 'state' | 'open' | 'sensors'> | undefined) {
  const read = () => ({
    state: playback.doorState(i) ?? live?.state ?? 'CLOSED',
    open: playback.doorOpen(i),
    sensors: playback.doorSensors(i) ?? live?.sensors ?? { approach: [], threshold: [], exit: [] },
  });
  const [drawn, setDrawn] = useState(read);
  useEffect(() => {
    const timer = setInterval(() => {
      const next = read();
      setDrawn((was) =>
        was.state === next.state &&
        Math.round(was.open * 100) === Math.round(next.open * 100) &&
        JSON.stringify(was.sensors) === JSON.stringify(next.sensors)
          ? was
          : next,
      );
    }, 200);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read polls the playback
  }, [i]);
  return drawn;
}

/** An automatic door: what it is doing, and where it leads. Its fault is simulated, and affects nothing real. */
function DoorCard({ id }: { id: string }) {
  const def = doorById.get(id)!;
  const i = DOORS.indexOf(def);
  const live = useLive((s) => s.live?.flow.doors?.[i]);
  const select = useUi((s) => s.selectDoor);
  const drawn = useDrawnDoor(i, live);
  const [choosing, setChoosing] = useState(false);
  if (!live) return null;
  const act = (body: { action: 'fault' | 'recover'; fault?: DoorFault }, done: string) =>
    void command(() => api(`/doors/${id}/actions`, { method: 'POST', body }), done);
  const clear = doorClearance(def, drawn.open);
  const faulted = live.state === 'FAULT';
  return (
    <Frame
      id={def.id}
      name={def.name}
      badge={<DoorBadge state={faulted ? 'FAULT' : drawn.state} />}
      onClose={() => select(null)}
      facts={
        <Facts>
          <Fact label="Building" value={def.buildingId} />
          <div className="col-span-2">
            {live.fault ? (
              <Fact label="Fault" value={DOOR_FAULTS[live.fault].label} tone="crit" />
            ) : (
              <Fact label="Connects" value={<span title={def.connects}>{def.connects}</span>} />
            )}
          </div>
        </Facts>
      }
      actions={
        faulted ? (
          <Button variant="ok" onClick={() => act({ action: 'recover' }, `${def.name} recovered`)}>
            <RotateCw size={14} aria-hidden /> Recover
          </Button>
        ) : choosing ? (
          <div className="flex flex-wrap gap-1" role="group" aria-label="Simulated fault">
            {DOOR_FAULT_IDS.map((f) => (
              <Button
                key={f}
                title={DOOR_FAULTS[f].note}
                onClick={() => {
                  setChoosing(false);
                  act(
                    { action: 'fault', fault: f },
                    `${def.name}: simulated ${DOOR_FAULTS[f].label.toLowerCase()}`,
                  );
                }}
              >
                {DOOR_FAULTS[f].label}
              </Button>
            ))}
          </div>
        ) : (
          <Button title="Simulated: only the simulated factory is affected" onClick={() => setChoosing(true)}>
            <OctagonAlert size={14} aria-hidden /> Simulate fault
          </Button>
        )
      }
      details={
        <dl className="grid grid-cols-2 gap-3 overflow-auto p-3 text-xs">
          <Fact label="Type" value={KIND[def.kind]} />
          <Fact label="Opening" value={`${Math.round(drawn.open * 100)} %`} />
          <Fact label="Clear" value={`${clear.width.toFixed(1)} × ${clear.height.toFixed(1)} m`} />
          {live.fault && <Fact label="Connects" value={def.connects} />}
          <Fact label="Opens in" value={`${Math.round(def.openMin * 60)} s`} />
          <Fact label="Closes in" value={`${Math.round(def.closeMin * 60)} s`} />
          <Fact label="Stays open" value={`${Math.round(def.holdMin * 60)} s`} />
          <Fact label="Through, last hour" value={live.passes} />
          <Fact label="Waiting" value={live.queue} tone={live.queue > 0 ? 'warn' : undefined} />
          <Fact
            label="Sensors"
            value={`${drawn.sensors.approach.length} near · ${drawn.sensors.threshold.length} in · ${drawn.sensors.exit.length} out`}
          />
          <p className="col-span-2 text-[11px] text-ink-3">
            Simulated door. In a fault nobody new goes through. One that cannot stop passes only through an
            opening that clears it; the interlock opens for it otherwise.
          </p>
        </dl>
      }
    />
  );
}

const KIND = { SLIDING: 'Sliding', ROLLING: 'Rolling shutter', SECTIONAL: 'Sectional' } as const;

function PlaceCard({ building, departmentId }: { building: BuildingId; departmentId: string | null }) {
  const b = buildingById.get(building)!;
  const d = departmentId ? departmentById.get(departmentId)! : null;
  const entered = useUi((s) => s.entered);
  const { enter, overview, setFloor } = useUi.getState();
  const k = useLive((s) => (d ? s.live?.kpis.departments[d.id] : s.live?.kpis.buildings[b.id]));
  const store = useLive((s) => (d ? s.live?.warehouses.find((w) => w.id === d.id) : undefined));
  if (!k) return null;
  return (
    <Frame
      name={d?.name ?? b.name}
      onClose={() => (d ? setFloor(d.floorId) : overview())}
      facts={
        <Facts>
          {store ? (
            <Fact label="Stored" value={`${store.occupied}/${store.total}`} />
          ) : (
            <Fact label="OEE" value={pct(k.oee, 0)} tone={oeeTone(k.oee)} />
          )}
          {store ? (
            <Fact label="Queue" value={store.queue} />
          ) : (
            <Fact label={`${k.unit}/min`} value={num(k.rate, k.rate < 10 ? 1 : 0)} />
          )}
          <Fact label="Alarms" value={k.activeAlarms} tone={k.activeAlarms > 0 ? 'crit' : undefined} />
        </Facts>
      }
      actions={
        !entered && (
          <Button variant="primary" onClick={() => enter(b.id)}>
            <DoorOpen size={14} aria-hidden /> Enter
          </Button>
        )
      }
      details={<ScopeDetails building={building} departmentId={departmentId} />}
    />
  );
}

function BatchCard({ id }: { id: string }) {
  const traced = useTrace((s) => (s.detail?.batch.id === id ? s.detail.batch : null));
  const live = useLive((s) => s.live?.flow.batches.find((x) => x.id === id) ?? null);
  const select = useUi((s) => s.selectBatch);
  const b = live ?? traced;
  return (
    <Frame
      id={b ? materialById.get(b.material)!.name : 'Batch'}
      name={id}
      badge={b && <BatchStatusBadge status={b.status} />}
      onClose={() => select(null)}
      facts={
        b && (
          <p className="truncate px-3 pb-2 text-xs text-ink-2" title={b.location}>
            {quantityOf(b.quantity, b.unit)} · {b.location}
          </p>
        )
      }
      actions={
        <Button disabled={!b} onClick={() => b && showIn3d(b)}>
          <Crosshair size={14} aria-hidden /> Locate
        </Button>
      }
      details={<BatchDetails key={id} id={id} />}
    />
  );
}

/** Whatever is selected. Nothing is shown while nothing is. */
export function ContextPanel() {
  const { batchId, machineId, departmentId, building, doorId } = useUi();
  if (doorId) return <DoorCard id={doorId} />;
  if (batchId) return <BatchCard id={batchId} />;
  if (machineId) return <MachineCard id={machineId} />;
  if (building && (departmentId || !useUi.getState().entered))
    return <PlaceCard building={building} departmentId={departmentId} />;
  return null;
}

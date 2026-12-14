import {
  type BuildingId,
  buildingById,
  departmentById,
  doorById,
  doorClearance,
  DOOR_FAULT_IDS,
  DOOR_FAULTS,
  type DoorFault,
  DOORS,
  machineById,
  materialById,
} from '@twin/shared';
import { Bell, Crosshair, DoorOpen, OctagonAlert, RotateCw } from 'lucide-react';
import { useState } from 'react';
import { api, command } from '../api';
import { useLive } from '../store/live';
import { useTrace } from '../store/trace';
import { useUi } from '../store/ui';
import { BatchStatusBadge, quantityOf, showIn3d } from './batch';
import { BatchDetails } from './BatchInspector';
import { Fact, Facts, Frame, KIND, PARTS, useDrawnDoor } from './Frame';
import { MachineDetails, ScopeDetails } from './Inspector';
import { Button, DoorBadge, num, oeeTone, pct, Segments, SEVERITY_COLOR, StatusBadge } from './ui';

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

import {
  ACTIVITY_NAME,
  activityAt,
  type BuildingId,
  buildingById,
  departmentById,
  departmentsOnFloor,
  doorById,
  DOORS,
  machineById,
  MACHINES,
  materialById,
  type MaterialType,
  PEOPLE,
  personById,
  PROFILES,
  warehouseById,
} from '@twin/shared';
import { DoorOpen, Grid3x3, OctagonPause, Play, ZoomIn } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Fact, Facts, Frame, KIND, PARTS, useDrawnDoor } from '../components/Frame';
import { Button, DoorBadge, Meter, Segments, StatusBadge } from '../components/ui';
import { machineModel, variantOf } from '../scene/machines';
import { driveOf } from '../scene/machines/drive';
import { machineCycles } from '../scene/machines/MachineBatch';
import { phaseOf } from '../scene/machines/motion';
import { PHASE_LABEL, phaseAt, phasesOf } from '../scene/machines/phases';
import { personNow } from '../scene/people/now';
import { t as say, useT } from '../i18n';
import { controllable, PAUSABLE, setMachinePaused } from '../sim/control';
import { processing, statusOf, useLive } from '../store/live';
import { useUi } from '../store/ui';
import { WHAT } from './words';

const Text = ({ children }: { children: ReactNode }) => (
  <p className="px-3 pb-2.5 text-xs leading-relaxed text-ink-2">{children}</p>
);

const names = (list: MaterialType[]) =>
  [...new Set(list)].map((m) => say(materialById.get(m)!.name)).join(', ') || '–';

/** What the machine is doing at this moment, read from the machine as it is drawn. */
function usePhase(id: string): { label: string; work: number } {
  const read = () => {
    const def = machineById.get(id)!;
    if (def.type === 'asrs') return { label: '', work: 0 };
    const drive = driveOf(id);
    const model = machineModel(def.type, variantOf(def));
    const at = phaseOf(machineCycles(drive, model));
    return {
      label: PHASE_LABEL[phaseAt(phasesOf(model), at, statusOf(id), processing(id))],
      work: Math.round(drive.work * 100),
    };
  };
  const [now, setNow] = useState(read);
  useEffect(() => {
    const timer = setInterval(
      () =>
        setNow((was) => {
          const next = read();
          return was.label === next.label && was.work === next.work ? was : next;
        }),
      250,
    );
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read polls the drawn machine
  }, [id]);
  return now;
}

function Doing({ id }: { id: string }) {
  const t = useT();
  const { label, work } = usePhase(id);
  const job = useLive((s) => s.live?.flow.machines[id]?.job ?? null);
  return (
    <>
      <div className="px-3 pb-2">
        <div className="mb-1 flex justify-between text-xs">
          <span className="font-semibold">{t(label)}</span>
          <span className="tnum text-ink-3">{work}%</span>
        </div>
        <Meter value={work / 100} label={t('This batch')} />
      </div>
      <dl className="space-y-1 px-3 pb-2.5 text-xs">
        {(
          [
            ['In', job ? names(job.inputs.map((i) => i.material)) : '–'],
            ['Out', job ? names([job.material]) : '–'],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex gap-3">
            <dt className="w-6 shrink-0 text-ink-3">{t(label)}</dt>
            <dd className="min-w-0 font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function CraneFacts({ id }: { id: string }) {
  const t = useT();
  const store = useLive((s) => s.live?.warehouses.find((w) => w.machineId === id));
  if (!store) return null;
  const item = warehouseById.get(store.id)!.items.find((i) => i.id === store.crane.itemId);
  const doing =
    store.crane.busy && item
      ? t(store.crane.direction === 'INBOUND' ? 'Storing {what}' : 'Fetching {what}', {
          what: t(item.name).toLowerCase(),
        })
      : t('Waiting');
  return (
    <Facts>
      <Fact label={t('Full')} value={`${Math.round((store.occupied / store.total) * 100)}%`} />
      <div className="col-span-2">
        <Fact label={t('Crane')} value={<span title={doing}>{doing}</span>} />
      </div>
    </Facts>
  );
}

/** Pause or resume, the same as the red button on the machine's panel. */
function PauseButton({ id }: { id: string }) {
  const t = useT();
  const status = useLive((s) => s.live?.machines[id]?.status ?? 'OFFLINE');
  const paused = status === 'PAUSED';
  if (!controllable(id)) return null;
  return (
    <Button
      className="flex-1"
      variant={paused ? 'ok' : 'danger'}
      disabled={!paused && !PAUSABLE.has(status)}
      title={t(paused ? 'Resume Machine' : 'Pause Machine')}
      onClick={() => setMachinePaused(id, !paused)}
    >
      {paused ? <Play size={14} aria-hidden /> : <OctagonPause size={14} aria-hidden />}
      {t(paused ? 'Resume' : 'Pause')}
    </Button>
  );
}

function MachineCard({ id }: { id: string }) {
  const t = useT();
  const def = machineById.get(id)!;
  const part = useUi((s) => s.machinePart);
  const close = useUi((s) => s.closeUp);
  const status = useLive((s) => s.live?.machines[id]?.status ?? 'OFFLINE');
  const { clearMachine, viewMachinePart, focusMachine } = useUi.getState();
  const crane = def.type === 'asrs';
  return (
    <Frame
      id={def.id}
      name={t(def.name)}
      badge={<StatusBadge status={status} />}
      onClose={clearMachine}
      facts={
        <>
          <p className="px-3 pb-1.5 text-[11px] text-ink-3">{t(PROFILES[def.type].label)}</p>
          <Text>{t(WHAT[def.stageId]!)}</Text>
          {crane ? <CraneFacts id={id} /> : <Doing key={id} id={id} />}
          {!crane && (
            <div className="px-3 pb-1">
              <Segments
                label={t('Look at')}
                value={part}
                options={PARTS.map((x) => ({ ...x, label: t(x.label) }))}
                onPick={viewMachinePart}
              />
            </div>
          )}
        </>
      }
      actions={
        <>
          <PauseButton id={id} />
          {!close && (
            <Button className="flex-1" onClick={() => focusMachine(id)}>
              <ZoomIn size={14} aria-hidden /> {t('Close-up')}
            </Button>
          )}
        </>
      }
    />
  );
}

function DoorCard({ id }: { id: string }) {
  const t = useT();
  const def = doorById.get(id)!;
  const i = DOORS.indexOf(def);
  const live = useLive((s) => s.live?.flow.doors[i]);
  const drawn = useDrawnDoor(i, live);
  const select = useUi((s) => s.selectDoor);
  return (
    <Frame
      name={t(def.name)}
      badge={<DoorBadge state={drawn.state} />}
      onClose={() => select(null)}
      facts={
        <Facts>
          <Fact label={t('Open')} value={`${Math.round(drawn.open * 100)}%`} />
          <div className="col-span-2">
            <Fact label={t(KIND[def.kind])} value={<span title={t(def.connects)}>{t(def.connects)}</span>} />
          </div>
        </Facts>
      }
    />
  );
}

/** Somebody at work. All of them are made up: there is a number, and nothing else to know about them. */
function PersonCard({ id }: { id: string }) {
  const t = useT();
  const def = personById.get(id)!;
  const select = useUi((s) => s.selectPerson);
  const read = () => {
    const now = personNow(PEOPLE.indexOf(def));
    if (!now) return '–';
    const { activity, note } = activityAt(now.step, now.t);
    return note ?? ACTIVITY_NAME[activity];
  };
  const [doing, setDoing] = useState(read);
  useEffect(() => {
    const timer = setInterval(() => setDoing(read()), 250);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read polls what is drawn
  }, [id]);
  return (
    <Frame
      name={t('Worker {id}', { id })}
      onClose={() => select(null)}
      facts={
        <>
          <dl className="space-y-1 px-3 pb-2 text-xs">
            {(
              [
                ['Activity', t(doing)],
                ['Department', t(departmentById.get(def.departmentId)!.name)],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="flex gap-3">
                <dt className="w-18 shrink-0 text-ink-3">{t(label)}</dt>
                <dd className="min-w-0 font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="px-3 pb-2.5 text-[11px] text-ink-3">{t('Fictional, for the simulation only.')}</p>
        </>
      }
    />
  );
}

function PlaceCard({ building, departmentId }: { building: BuildingId; departmentId: string | null }) {
  const t = useT();
  const b = buildingById.get(building)!;
  const d = departmentId ? departmentById.get(departmentId)! : null;
  const entered = useUi((s) => s.entered);
  const { enter, overview, setFloor, selectMachine, selectPerson, setModule } = useUi.getState();
  const store = useLive((s) => (d ? s.live?.warehouses.find((w) => w.id === d.id) : undefined));
  const machines = MACHINES.filter((m) => (d ? m.departmentId === d.id : m.buildingId === b.id));
  // Who works here, to reach somebody standing behind a machine: chosen here, they are marked over everything.
  const workers = d ? PEOPLE.filter((p) => p.departmentId === d.id) : [];
  return (
    <Frame
      name={t(d?.name ?? b.name)}
      onClose={() => (d ? setFloor(d.floorId) : overview())}
      facts={
        <>
          {!d && (
            <Text>
              {t(
                b.floors.length > 1
                  ? '{focus}. {machines} machines in {departments} departments on {floors} floors.'
                  : '{focus}. {machines} machines in {departments} departments.',
                {
                  focus: t(b.focus),
                  machines: machines.length,
                  departments: b.floors.flatMap((f) => departmentsOnFloor(f.id)).length,
                  floors: b.floors.length,
                },
              )}
            </Text>
          )}
          {store && (
            <Facts>
              <Fact label={t('Full')} value={`${Math.round((store.occupied / store.total) * 100)}%`} />
              <div className="col-span-2">
                <Fact
                  label={t('Pallets')}
                  value={t('{n} of {total}', { n: store.occupied, total: store.total })}
                />
              </div>
            </Facts>
          )}
          {d && (
            <div className="min-h-0 overflow-y-auto px-2 pb-2">
              <ul aria-label={t('Machines')}>
                {machines.map((m) => (
                  <li key={m.id}>
                    <button
                      onClick={() => selectMachine(m.id)}
                      className="w-full truncate rounded-md px-1.5 py-1 text-left text-xs text-ink-2 hover:bg-white/8 hover:text-ink"
                    >
                      {t(m.name)}
                    </button>
                  </li>
                ))}
              </ul>
              {workers.length > 0 && (
                <>
                  <h3 className="px-1.5 pt-2 pb-0.5 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
                    {t('Workers')}
                  </h3>
                  <ul aria-label={t('Workers')} className="flex flex-wrap gap-1 px-1">
                    {workers.map((p) => (
                      <li key={p.id}>
                        <button
                          onClick={() => selectPerson(p.id)}
                          title={t('Find worker {id}', { id: p.id })}
                          className="rounded-md border border-line px-1.5 py-0.5 text-[11px] text-ink-2 hover:bg-white/8 hover:text-ink"
                        >
                          {p.id}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </>
      }
      actions={
        !entered ? (
          <Button variant="primary" className="flex-1" onClick={() => enter(b.id)}>
            <DoorOpen size={14} aria-hidden /> {t('Enter')}
          </Button>
        ) : (
          store && (
            <Button className="flex-1" onClick={() => setModule('warehouse')}>
              <Grid3x3 size={14} aria-hidden /> {t('Rack map')}
            </Button>
          )
        )
      }
    />
  );
}

const DOCK_NAMES: Record<string, string> = { DOCK: 'Shipping dock', RECV: 'Receiving dock' };
const placeName = (id: string | null) => say((id && (DOCK_NAMES[id] ?? machineById.get(id)?.name)) || '–');

/** The goods that were clicked: what they are, and where they are going. */
function GoodsCard({ id }: { id: string }) {
  const t = useT();
  const b = useLive((s) => s.live?.flow.batches.find((x) => x.id === id) ?? null);
  const select = useUi((s) => s.selectBatch);
  const [from, to] = [placeName(b?.machineId ?? null), placeName(b?.destination ?? null)];
  return (
    <Frame
      name={t(b ? materialById.get(b.material)!.name : 'Goods')}
      onClose={() => select(null)}
      facts={
        b ? (
          <dl className="space-y-1 px-3 pb-2 text-xs">
            <div className="flex gap-3">
              <dt className="w-8 shrink-0 text-ink-3">{t(b.destination ? 'From' : 'At')}</dt>
              <dd className="min-w-0 font-medium">{from}</dd>
            </div>
            {b.destination && (
              <div className="flex gap-3">
                <dt className="w-8 shrink-0 text-ink-3">{t('To')}</dt>
                <dd className="min-w-0 font-medium">{to}</dd>
              </div>
            )}
          </dl>
        ) : (
          <Text>{t('No longer on the floor: stored, shipped or made into the next product.')}</Text>
        )
      }
    />
  );
}

/** Whatever is selected. Nothing is shown while nothing is. */
export function Cards() {
  const { batchId, machineId, departmentId, building, doorId, personId, entered } = useUi();
  if (doorId) return <DoorCard id={doorId} />;
  if (personId) return <PersonCard key={personId} id={personId} />;
  if (batchId) return <GoodsCard key={batchId} id={batchId} />;
  if (machineId) return <MachineCard id={machineId} />;
  if (building && (departmentId || !entered))
    return <PlaceCard building={building} departmentId={departmentId} />;
  return null;
}

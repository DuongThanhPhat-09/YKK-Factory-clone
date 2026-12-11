import {
  type BuildingId,
  buildingById,
  departmentById,
  doorById,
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
import type { ReactNode } from 'react';
import { api, command } from '../api';
import { useLive } from '../store/live';
import { useTrace } from '../store/trace';
import { useUi } from '../store/ui';
import { BatchStatusBadge, quantityOf, showIn3d } from './batch';
import { BatchDetails } from './BatchInspector';
import { MachineDetails, ScopeDetails } from './Inspector';
import { Button, DoorBadge, num, oeeTone, pct, SEVERITY_COLOR, StatusBadge } from './ui';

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

function MachineCard({ id }: { id: string }) {
  const def = machineById.get(id)!;
  const live = useLive((s) => s.live?.machines[id]);
  const alarm = useLive((s) => s.live?.alarms.find((a) => a.machineId === id) ?? null);
  const clear = useUi((s) => s.clearMachine);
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
  if (!live) return null;
  const act = (action: 'fault' | 'recover', done: string) =>
    void command(() => api(`/doors/${id}/actions`, { method: 'POST', body: { action } }), done);
}

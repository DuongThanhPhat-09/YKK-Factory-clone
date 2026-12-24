import { type DoorLive } from '@twin/shared';
import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { useT } from '../i18n';
import { playback } from '../scene/flow/FlowGoods';
import { type MachinePart, useUi } from '../store/ui';
import { Button } from './ui';

const TONE = { ok: 'text-emerald-400', warn: 'text-amber-400', crit: 'text-red-400' } as const;

export function Fact({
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
      <dt className="text-[11px] text-ink-3">{label}</dt>
      <dd className={`tnum truncate text-sm font-semibold ${tone ? TONE[tone] : ''}`}>{value}</dd>
    </div>
  );
}

export const Facts = ({ children }: { children: ReactNode }) => (
  <dl className="grid grid-cols-3 gap-2 px-3 pb-2">{children}</dl>
);

/** The frame all selections share: what it is, the essentials, and the rest on request. */
export function Frame({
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
  /** The rest, shown on request. Without it there is no such button. */
  details?: ReactNode;
  onClose: () => void;
}) {
  const t = useT();
  const open = useUi((s) => s.details) && details !== undefined;
  const setDetails = useUi((s) => s.setDetails);
  const icon =
    'grid size-7 shrink-0 place-items-center pointer-coarse:size-9 rounded-lg text-ink-3 hover:bg-white/8 hover:text-ink';
  return (
    <motion.aside
      aria-label={t('Selection')}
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
          <button className={icon} aria-label={t('Less')} title={t('Less')} onClick={() => setDetails(false)}>
            <ChevronRight size={16} aria-hidden />
          </button>
        )}
        <button className={icon} aria-label={t('Close')} title={t('Close')} onClick={onClose}>
          <X size={16} aria-hidden />
        </button>
      </header>
      {facts}
      {open ? (
        <div className="flex min-h-0 flex-1 flex-col border-t border-line/60">{details}</div>
      ) : (
        <footer className="flex gap-1.5 px-3 pt-1 pb-3">
          {actions}
          {details && (
            <Button className="flex-1" onClick={() => setDetails(true)}>
              <ChevronLeft size={14} aria-hidden /> {t('Details')}
            </Button>
          )}
        </footer>
      )}
    </motion.aside>
  );
}

export const PARTS: { id: MachinePart; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'input', label: 'Input' },
  { id: 'process', label: 'Process' },
  { id: 'output', label: 'Output' },
];

export const KIND = { SLIDING: 'Sliding', ROLLING: 'Rolling shutter', SECTIONAL: 'Sectional' } as const;

/**
 * A door as it is drawn: its state and opening at the moment the scene shows, which the vehicles around it share. The
 * live message runs a little ahead of what is drawn; the card follows the picture.
 */
export function useDrawnDoor(i: number, live: Pick<DoorLive, 'state' | 'open' | 'sensors'> | undefined) {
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

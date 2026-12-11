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
}

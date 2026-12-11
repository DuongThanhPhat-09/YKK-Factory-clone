import {
  buildingById,
  BUILDINGS,
  departmentById,
  DISCLAIMER,
  floorHeightOf,
  type LiftLive,
  LIFTS,
  type LogisticsLive,
  machineById,
} from '@twin/shared';
import {
  ArrowDownToLine,
  ArrowUpDown,
  ArrowUpFromLine,
  CirclePause,
  type LucideIcon,
  OctagonX,
  Package,
  Truck,
} from 'lucide-react';
import { BarList } from '../components/charts';
import { Card, Empty, Meter, num, Page, pct } from '../components/ui';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';

function Figure({
  icon: Icon,
  label,
  value,
  unit,
  tone = 'text-ink-3',
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  unit?: string;
  tone?: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3">
      <Icon size={22} aria-hidden className={tone} />
      <div className="leading-tight">
        <div className="tnum text-xl font-semibold">
          {value}
          {unit && <span className="ml-1 text-xs font-normal text-ink-3">{unit}</span>}
        </div>
        <div className="text-[11px] text-ink-3">{label}</div>
      </div>
    </div>
  );
}

const LEVELS = [
  { label: 'Clear', color: '#10B981' },
  { label: 'Busy', color: '#FACC15' },
  { label: 'Congested', color: '#F97316' },
] as const;
/** How held up traffic is, from the share of vehicles that wait. */
const levelOf = (share: number) => LEVELS[share < 0.3 ? 0 : share < 0.55 ? 1 : 2];

function Place({
  name,
  f,
  onClick,
}: {
  name: string;
  f: LogisticsLive['floors'][number];
  onClick: () => void;
}) {
  const level = levelOf(f.congestion);
}

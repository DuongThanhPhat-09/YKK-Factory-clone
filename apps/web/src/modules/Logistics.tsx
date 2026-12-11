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
  return (
    <button
      onClick={onClick}
      aria-label={`${name}: ${level.label}, ${f.moving} moving, ${f.waiting} waiting`}
      className="flex w-full items-center gap-3 rounded-r-lg border-l-4 bg-panel-2/60 px-3 py-2.5 text-left transition-colors hover:bg-panel-2"
      style={{ borderColor: level.color }}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-medium">{name}</span>
        <span className="block text-[11px] text-ink-2">{level.label}</span>
      </span>
      <span className="tnum flex items-center gap-1 text-xs" title="Moving">
        <Truck size={13} aria-hidden className="text-ink-3" /> {f.moving}
      </span>
      <span className="tnum flex items-center gap-1 text-xs" title="Waiting">
        <CirclePause size={13} aria-hidden className="text-ink-3" /> {f.waiting}
      </span>
    </button>
  );
}

/** The site from the front: floors on top of each other, and the yard below. */
function Traffic({ floors }: { floors: LogisticsLive['floors'] }) {
  const { enter, overview } = useUi.getState();
  const by = new Map(floors.map((f) => [f.floorId, f]));
  const yard = by.get('YARD');
  return (
    <Card title="Traffic" hint={`Judged by how many vehicles wait. ${DISCLAIMER}.`}>
      <div className="grid gap-3 sm:grid-cols-3">
        {BUILDINGS.map((b) => (
          <div key={b.id} className="flex flex-col justify-end gap-1">
            <div className="text-[11px] text-ink-3">{b.name}</div>
            {[...b.floors].reverse().map((f) => {
              const x = by.get(f.id);
              return x ? <Place key={f.id} name={f.name} f={x} onClick={() => enter(b.id, f.id)} /> : null;
            })}
          </div>
        ))}
      </div>
      {yard && (
        <div className="mt-3">
          <Place name="Yard" f={yard} onClick={overview} />
        </div>
      )}
    </Card>
  );
}

const PHASE: Record<LiftLive['phase'], string> = {
  IDLE: 'Free',
  CALLED: 'Coming',
  BOARDING: 'Loading',
  MOVING: 'Moving',
  LEAVING: 'Unloading',
};

function Lift({ l }: { l: LiftLive }) {
  const b = buildingById.get(l.buildingId)!;
  const [low, high] = [floorHeightOf(b.floors[0]!.id), floorHeightOf(b.floors.at(-1)!.id)];
  const at = (l.y - low) / (high - low);
}

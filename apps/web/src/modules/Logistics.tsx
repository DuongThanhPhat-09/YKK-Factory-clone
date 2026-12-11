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
  return (
    <div className="flex gap-3">
      <div aria-hidden className="relative w-7 shrink-0 rounded-md border border-line bg-[#0b1220]">
        <i
          className={`absolute inset-x-0.5 h-5 rounded transition-[bottom] duration-500 ${l.vehicleId ? 'bg-accent' : 'bg-line'}`}
          style={{ bottom: `calc(${at} * (100% - 24px) + 2px)` }}
        />
      </div>
      <div className="min-w-0 flex-1 text-xs">
        <div className="flex justify-between">
          <b className="font-medium">{b.name}</b>
          <span className="text-ink-2">{PHASE[l.phase]}</span>
        </div>
        <div className="mt-2 mb-1 flex justify-between text-[11px] text-ink-3">
          <span>In use</span>
          <span className="tnum text-ink">{pct(l.use, 0)}</span>
        </div>
        <Meter value={l.use} label={`${b.name} lift in use`} />
        <div className="mt-2 flex justify-between text-[11px] text-ink-3">
          <span>Queue</span>
          <span className="tnum text-ink">{l.queue}</span>
        </div>
      </div>
    </div>
  );
}

function Stations({ s }: { s: LogisticsLive['stations'] }) {
  return (
    <Card
      title="Stations"
      right={
        <span className="tnum text-[11px] text-ink-3">
          {s.busy} busy · {s.queued} queueing
        </span>
      }
    >
      {s.top.length === 0 ? (
        <Empty>All free</Empty>
      ) : (
        <ul className="text-xs">
          {s.top.map((x) => (
            <li
              key={`${x.machineId}${x.side}`}
              className="flex items-center gap-2 border-b border-line/60 py-1.5 last:border-0"
            >
              {x.side === 'OUT' ? (
                <ArrowUpFromLine size={13} aria-label="Loading" className="shrink-0 text-ink-3" />
              ) : (
                <ArrowDownToLine size={13} aria-label="Unloading" className="shrink-0 text-ink-3" />
              )}
              <span className="truncate">{machineById.get(x.machineId)?.name ?? 'Shipping dock'}</span>
              <span className="tnum ml-auto whitespace-nowrap text-ink-2">
                {x.queue > 0 ? `${x.queue} queueing` : 'Busy'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Deliveries under way, by where they go. */
function Deliveries() {
  const rows = useLive((s) => {
    const n = new Map<string, number>();
    for (const t of s.live?.flow.transports ?? []) {
      const id = machineById.get(t.to)?.departmentId;
      const name = id ? departmentById.get(id)!.short : 'Dock';
      n.set(name, (n.get(name) ?? 0) + 1);
    }
    return JSON.stringify([...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8));
  });
  const data = (JSON.parse(rows) as [string, number][]).map(([name, value]) => ({ name, value }));
  return (
    <Card title="Deliveries to">
      <BarList data={data} format={(v) => num(v)} />
    </Card>
  );
}

/** How transport is doing as a whole. */
export default function Logistics() {
  const l = useLive((s) => s.live?.flow.logistics);
  const lifts = useLive((s) => s.live?.flow.lifts);
  if (!l || !lifts) return <Page title="Logistics" />;
  const use = lifts.reduce((n, x) => n + x.use, 0) / Math.max(1, LIFTS.length);
  return (
    <Page title="Logistics">
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Figure
          icon={Truck}
          label="Active vehicles"
          value={num(l.active)}
          unit={`/ ${l.vehicles}`}
          tone="text-emerald-400"
        />
        <Figure icon={CirclePause} label="Waiting" value={num(l.waiting)} tone="text-yellow-400" />
        <Figure
          icon={OctagonX}
          label="Blocked"
          value={num(l.blocked)}
          tone={l.blocked > 0 ? 'text-red-400' : 'text-ink-3'}
        />
        <Figure
          icon={Package}
          label={l.urgent > 0 ? `Deliveries · ${l.urgent} urgent` : 'Deliveries'}
          value={num(l.deliveries)}
        />
        <Figure icon={ArrowUpDown} label="Lift use" value={pct(use, 0)} />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <Traffic floors={l.floors} />
        </div>
        <Card title="Lifts">
          <div className="space-y-5">
            {lifts.map((x) => (
              <Lift key={x.buildingId} l={x} />
            ))}
          </div>
        </Card>
        <div className="xl:col-span-2">
          <Deliveries />
        </div>
        <Stations s={l.stations} />
      </div>
    </Page>
  );
}

import { formatSimTime, MACHINES } from '@twin/shared';
import {
  Bell,
  CircleCheck,
  FlaskConical,
  Gauge,
  type LucideIcon,
  Package,
  Pause,
  Play,
  RotateCcw,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useState } from 'react';
import { api, command } from '../api';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';
import { Button, compact, IconButton, num, Popover, Segments, Tip } from './ui';

export const control = (body: object, done?: string) =>
  command(() => api('/simulation', { method: 'POST', body }), done);

function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="hidden size-8 shrink-0 sm:block" aria-hidden>
      <rect width="32" height="32" rx="7" fill="#0d1a2c" stroke="#21405f" />
      <path
        d="M6 24V14l6 4v-4l6 4v-4l8 5v5z"
        fill="none"
        stroke="#00D4FF"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M10 8.5h12" stroke="#10B981" strokeWidth="2" strokeDasharray="2 2" />
    </svg>
  );
}

function Kpi({
  label,
  hint,
  value,
  unit,
  icon: Icon,
  tone = 'text-ink-3',
  onClick,
}: {
  label: string;
  hint: string;
  value: string;
  unit?: string;
  icon: LucideIcon;
  tone?: string;
  onClick: () => void;
}) {
  return (
    <Tip label={hint} side="bottom">
      <button
        onClick={onClick}
        className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-left sm:px-2.5 transition-colors hover:bg-white/6"
      >
        <Icon size={18} aria-hidden className={`hidden transition-colors sm:block ${tone}`} />
        <span className="leading-tight">
          <span className="block text-[10px] text-ink-3">{label}</span>
          <span className="tnum block text-sm font-semibold whitespace-nowrap">
            {value}
            {unit && <span className="ml-1 hidden text-[10px] sm:inline font-normal text-ink-3">{unit}</span>}
          </span>
        </span>
      </button>
    </Tip>
  );
}

/** The four figures that matter most. */
function Kpis() {
  const setModule = useUi((s) => s.setModule);
  const openDashboard = useUi((s) => s.openDashboard);
  const output = useLive((s) => s.live?.kpis.site.output ?? 0);
  const oee = useLive((s) => Math.round((s.live?.kpis.site.oee ?? 0) * 100));
  const running = useLive(
    (s) => Object.values(s.live?.machines ?? {}).filter((m) => m.status === 'RUNNING').length,
  );
  const alarms = useLive((s) => s.live?.alarms.filter((a) => a.status === 'ACTIVE').length ?? 0);
  const critical = useLive(
    (s) => s.live?.alarms.some((a) => a.severity === 'CRITICAL' && a.status === 'ACTIVE') ?? false,
  );
  const site = () => openDashboard('site', 'site');
  return (
    <div role="group" aria-label="Key figures" className="flex items-center">
      <Kpi
        label="Production"
        hint="Zippers packed in the last hour"
        value={compact(output)}
        unit="pcs/h"
        icon={Package}
        onClick={site}
      />
      <Kpi
        label="OEE"
        hint="Overall equipment effectiveness, last hour"
        value={`${oee}%`}
        icon={Gauge}
        tone={oee >= 80 ? 'text-emerald-400' : oee >= 60 ? 'text-amber-400' : 'text-red-400'}
        onClick={site}
      />
      <Kpi
        label="Running"
        hint="Machines running now"
        value={num(running)}
        unit={`/ ${MACHINES.length}`}
        icon={CircleCheck}
        tone="text-emerald-400"
        onClick={() => setModule('machines')}
      />
      <Kpi
        label="Alarms"
        hint={critical ? 'Critical alarms are active' : 'Active alarms'}
        value={num(alarms)}
        icon={Bell}
        tone={critical ? 'text-red-400' : alarms > 0 ? 'text-amber-400' : 'text-ink-3'}
        onClick={() => setModule('alarms')}
      />
    </div>
  );
}

function Reset({ disabled }: { disabled: boolean }) {
  const [busy, setBusy] = useState(false);
  if (disabled || busy)
    return <IconButton label={busy ? 'Resetting…' : 'Reset simulation'} icon={RotateCcw} disabled />;
  return (
    <Popover label="Reset simulation" icon={RotateCcw} side="bottom">
      {(close) => (
        <Button
          variant="danger"
          className="w-full whitespace-nowrap"
          onClick={() => {
            close();
            setBusy(true);
            void control({ action: 'reset' }, 'Simulation reset').then(() => setBusy(false));
          }}
        >
          Confirm reset
        </Button>
      )}
    </Popover>
  );
}

export function TopBar() {
  const connection = useLive((s) => s.connection);
  const running = useLive((s) => s.live?.running ?? false);
  const speed = useLive((s) => s.live?.speed ?? 1);
  const clock = useLive((s) => (s.live ? formatSimTime(s.live.t) : '--'));
  const started = useLive((s) => (s.live?.t ?? 0) > 1440);
  const scenario = useLive((s) => s.live?.scenario ?? null);
  const setModule = useUi((s) => s.setModule);
  const offline = connection !== 'open';

  return (
    <header className="relative z-40 flex h-13 shrink-0 items-center gap-1 border-b border-line bg-[#0b1220] px-1.5 sm:gap-3 sm:px-3">
      <Logo />
      <h1 className="hidden truncate text-xs font-bold tracking-wide xl:block">
        YKK NHON TRACH DIGITAL TWIN
      </h1>
      <span aria-hidden className="hidden h-6 w-px bg-line xl:block" />
      <Kpis />
      <span className="flex-1" />
      {scenario && (
        <Tip label="Scenario running" side="bottom">
          <button
            onClick={() => setModule('lab')}
            className="hidden max-w-44 items-center gap-1.5 truncate rounded-full border border-warn/40 bg-warn/10 px-2.5 py-1 text-xs text-amber-300 lg:flex"
          >
            <FlaskConical size={14} aria-hidden /> <span className="truncate">{scenario.name}</span>
          </button>
        </Tip>
      )}
      <div className="flex items-center gap-1" role="group" aria-label="Simulation">
        <span
          className="tnum hidden px-1 font-mono text-xs text-ink-2 sm:block"
          title="Simulated day and time"
        >
          {clock}
        </span>
        <IconButton
          label={running ? 'Pause' : started ? 'Resume' : 'Start'}
          icon={running ? Pause : Play}
          side="bottom"
          disabled={offline}
          onClick={() => void control({ action: running ? 'pause' : started ? 'resume' : 'start' })}
        />
        <Segments
          label="Speed"
          value={speed}
          disabled={offline}
          options={[1, 2, 5].map((x) => ({ id: x, label: `${x}×` }))}
          onPick={(x) => void control({ action: 'speed', speed: x })}
        />
        <span className="hidden sm:block">
          <Reset disabled={offline} />
        </span>
      </div>
      <Tip
        label={connection === 'open' ? 'Live' : connection === 'lost' ? 'Reconnecting' : 'Connecting'}
        side="left"
      >
        <span
          role="status"
          className={offline ? 'text-amber-400' : 'text-emerald-400'}
          aria-label={connection === 'open' ? 'Live' : 'Not connected'}
        >
          {offline ? <WifiOff size={16} aria-hidden /> : <Wifi size={16} aria-hidden />}
        </span>
      </Tip>
    </header>
  );
}

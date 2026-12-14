import { formatSimTime } from '@twin/shared';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { Logo } from '../components/Logo';
import { Button, IconButton, Popover, Segments } from '../components/ui';
import { order } from '../sim/link';
import { SPEEDS } from '../sim/runner';
import { useLive } from '../store/live';

const SPEED_OPTIONS = SPEEDS.map((x) => ({ id: x as number, label: `${x}×` }));

/** The clock of the factory, and how fast it goes. */
export function TopBar() {
  const ready = useLive((s) => s.live !== null);
  const running = useLive((s) => s.live?.running ?? false);
  const speed = useLive((s) => s.live?.speed ?? 1);
  const clock = useLive((s) => (s.live ? formatSimTime(s.live.t) : '--'));
  return (
    <header className="relative z-40 flex h-12 shrink-0 items-center gap-2 border-b border-line bg-[#0b1220] px-2 sm:gap-3 sm:px-3">
      <Logo />
      <h1 className="truncate text-xs font-bold tracking-wide">
        YKK NHON TRACH <span className="hidden font-medium text-ink-2 sm:inline">3D factory simulation</span>
      </h1>
      <span className="flex-1" />
      <div className="flex items-center gap-1" role="group" aria-label="Simulation">
        <span
          className="tnum hidden px-1 font-mono text-xs text-ink-2 sm:block"
          title="Simulated day and time"
        >
          {clock}
        </span>
        <IconButton
          label={running ? 'Pause' : 'Resume'}
          icon={running ? Pause : Play}
          side="bottom"
          disabled={!ready}
          onClick={() => order({ action: running ? 'pause' : 'resume' })}
        />
        <Segments
          label="Speed"
          value={speed}
          disabled={!ready}
          options={SPEED_OPTIONS}
          onPick={(x) => order({ action: 'speed', speed: x })}
        />
        <span className="hidden sm:block">
          <Popover label="Start again" icon={RotateCcw} side="bottom">
            {(close) => (
              <Button
                variant="danger"
                className="w-full whitespace-nowrap"
                onClick={() => {
                  close();
                  order({ action: 'reset' });
                }}
              >
                Start again
              </Button>
            )}
          </Popover>
        </span>
      </div>
    </header>
  );
}

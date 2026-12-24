import { formatSimTime } from '@twin/shared';
import { Check, Link, Pause, Play, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Logo } from '../components/Logo';
import { Button, IconButton, Popover, Segments } from '../components/ui';
import { useT } from '../i18n';
import { order } from '../sim/link';
import { SPEEDS } from '../sim/runner';
import { useLive } from '../store/live';

const SPEED_OPTIONS = SPEEDS.map((x) => ({ id: x as number, label: `${x}×` }));

/** Copies the address, which says where one is (see store/place). A phone has a button of its own for that. */
function CopyLink() {
  const t = useT();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  // Browsers offer the clipboard to secure pages only.
  if (!navigator.clipboard) return null;
  return (
    <span className="hidden sm:block">
      <IconButton
        label={t(copied ? 'Link copied' : 'Copy link')}
        icon={copied ? Check : Link}
        side="bottom"
        onClick={() =>
          navigator.clipboard.writeText(location.href).then(
            () => setCopied(true),
            () => undefined,
          )
        }
      />
      <span role="status" className="sr-only">
        {copied && t('Link copied')}
      </span>
    </span>
  );
}

/** The clock of the factory, and how fast it goes. */
export function TopBar() {
  const t = useT();
  const ready = useLive((s) => s.live !== null);
  const running = useLive((s) => s.live?.running ?? false);
  const speed = useLive((s) => s.live?.speed ?? 1);
  const clock = useLive((s) => (s.live ? formatSimTime(s.live.t) : '--'));
  return (
    <header className="relative z-40 flex h-12 shrink-0 items-center gap-2 border-b border-line bg-[#0b1220] px-2 sm:gap-3 sm:px-3">
      <Logo />
      <h1 className="truncate text-xs font-bold tracking-wide">
        YKK NHON TRACH{' '}
        <span className="hidden font-medium text-ink-2 sm:inline">{t('3D factory simulation')}</span>
      </h1>
      <span className="flex-1" />
      <CopyLink />
      <div className="flex items-center gap-1" role="group" aria-label={t('Simulation')}>
        <span
          className="tnum hidden px-1 font-mono text-xs text-ink-2 sm:block"
          title={t('Simulated day and time')}
        >
          {clock}
        </span>
        <IconButton
          label={t(running ? 'Pause' : 'Resume')}
          icon={running ? Pause : Play}
          side="bottom"
          disabled={!ready}
          onClick={() => order({ action: running ? 'pause' : 'resume' })}
        />
        <Segments
          label={t('Speed')}
          value={speed}
          disabled={!ready}
          options={SPEED_OPTIONS}
          onPick={(x) => order({ action: 'speed', speed: x })}
        />
        <span className="hidden sm:block">
          <Popover label={t('Start again')} icon={RotateCcw} side="bottom">
            {(close) => (
              <Button
                variant="danger"
                className="w-full whitespace-nowrap"
                onClick={() => {
                  close();
                  order({ action: 'reset' });
                }}
              >
                {t('Start again')}
              </Button>
            )}
          </Popover>
        </span>
      </div>
    </header>
  );
}

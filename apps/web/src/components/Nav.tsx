import { useEffect, useRef, useState } from 'react';
import { type SectionDef, sectionOf, SECTIONS } from '../nav';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';

const item = (on: boolean) =>
  `relative flex w-full flex-1 flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-medium transition-colors duration-150 md:flex-none md:py-2.5 ${on ? 'bg-accent/12 text-accent' : 'text-ink-3 hover:bg-white/5 hover:text-ink'}`;

/** Everything that is not needed all the time. */
function More({ section, on }: { section: SectionDef; on: boolean }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const module = useUi((s) => s.module);
  const setModule = useUi((s) => s.setModule);
  const alarms = useLive((s) => s.live?.alarms.filter((a) => a.status === 'ACTIVE').length ?? 0);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
}

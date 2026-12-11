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
  return (
    <div
      ref={root}
      className="relative flex flex-1 md:flex-none"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        e.stopPropagation();
        setOpen(false);
        root.current?.querySelector('button')?.focus();
      }}
    >
      <button
        aria-haspopup="true"
        aria-expanded={open}
        aria-current={on ? 'page' : undefined}
        onClick={() => setOpen(!open)}
        className={item(on || open)}
      >
        <section.icon size={20} aria-hidden /> {section.label}
        {alarms > 0 && (
          <i aria-hidden className="absolute top-1.5 right-4 size-2 rounded-full bg-crit md:right-3.5" />
        )}
      </button>
      {open && (
        <ul
          aria-label="More"
          className="pop absolute right-0 bottom-full z-50 mb-2 w-48 rounded-xl p-1 md:right-auto md:bottom-0 md:left-full md:mb-0 md:ml-2"
        >
          {section.pages.map((p) => (
            <li key={p.id}>
              <button
                aria-current={module === p.id ? 'page' : undefined}
                onClick={() => {
                  setModule(p.id);
                  setOpen(false);
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs ${module === p.id ? 'bg-accent/15 font-semibold text-accent' : 'text-ink-2 hover:bg-white/8 hover:text-ink'}`}
              >
                <p.icon size={16} aria-hidden /> {p.label}
                {p.id === 'alarms' && alarms > 0 && (
                  <span className="tnum ml-auto rounded-full bg-crit px-1.5 text-[10px] font-bold text-white">
                    {alarms}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Nav() {
  const module = useUi((s) => s.module);
  const setModule = useUi((s) => s.setModule);
  const current = sectionOf(module).id;
  return (
    <nav
      aria-label="Main"
      className="z-30 flex shrink-0 gap-1 border-t border-line bg-[#0b1220] px-1.5 py-1 md:w-[76px] md:flex-col md:border-t-0 md:border-r md:py-2"
    >
      {SECTIONS.map((s) =>
        s.id === 'more' ? (
          <More key={s.id} section={s} on={current === s.id} />
        ) : (
          <button
            key={s.id}
            aria-current={current === s.id ? 'page' : undefined}
            onClick={() => setModule(s.pages[0]!.id)}
            className={item(current === s.id)}
          >
            <s.icon size={20} aria-hidden /> {s.label}
          </button>
        ),
      )}
    </nav>
  );
}

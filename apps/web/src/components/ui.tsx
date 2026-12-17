import { type DoorState, type MachineStatus, type Severity, STATUS_COLORS } from '@twin/shared';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CircleCheck,
  CirclePause,
  DoorClosed,
  DoorOpen,
  Hand,
  Info as InfoIcon,
  type LucideIcon,
  OctagonAlert,
  OctagonPause,
  OctagonX,
  PowerOff,
  TriangleAlert,
  Wrench,
} from 'lucide-react';
import { type ButtonHTMLAttributes, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { sectionOf } from '../nav';
import { useUi } from '../store/ui';

// ---- formatting

export const title = (word: string) => word[0] + word.slice(1).toLowerCase();
export const pct = (v: number, digits = 1) => `${(v * 100).toFixed(digits)}%`;
export function num(v: number, digits = 0): string {
  return v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
export function compact(v: number): string {
  return Math.abs(v) >= 10_000 ? `${(v / 1000).toFixed(1)}K` : num(v);
}
export const rate = (v: number, unit: string) => `${num(v, v < 10 ? 2 : v < 100 ? 1 : 0)} ${unit}/min`;
export function duration(min: number): string {
  if (min < 60) return `${num(min, min < 10 ? 1 : 0)} min`;
  return `${Math.floor(min / 60)} h ${Math.round(min % 60)} min`;
}

// ---- building blocks

const VARIANT = {
  primary: 'bg-accent text-slate-950 hover:brightness-110 font-semibold',
  ghost: 'bg-panel-2 text-ink border border-line hover:border-ink-3',
  danger: 'bg-crit/15 text-red-300 border border-crit/40 hover:bg-crit/25',
  warn: 'bg-warn/15 text-amber-300 border border-warn/40 hover:bg-warn/25',
  ok: 'bg-ok/15 text-emerald-300 border border-ok/40 hover:bg-ok/25',
} as const;

export function Button({
  variant = 'ghost',
  className = '',
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANT }) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs transition disabled:cursor-not-allowed disabled:opacity-40 ${VARIANT[variant]} ${className}`}
      {...p}
    />
  );
}

// ---- status: always a colour, a shape and a word

export const STATUS: Record<MachineStatus, { label: string; icon: LucideIcon }> = {
  RUNNING: { label: 'Running', icon: CircleCheck },
  IDLE: { label: 'Idle', icon: CirclePause },
  WARNING: { label: 'Warning', icon: TriangleAlert },
  PAUSED: { label: 'Paused', icon: OctagonPause },
  FAULT: { label: 'Fault', icon: OctagonX },
  MAINTENANCE: { label: 'Maintenance', icon: Wrench },
  OFFLINE: { label: 'Offline', icon: PowerOff },
};

export function StatusIcon({ status, size = 14 }: { status: MachineStatus; size?: number }) {
  const { label, icon: Icon } = STATUS[status];
  return (
    <Icon
      size={size}
      role="img"
      aria-label={label}
      className="shrink-0 transition-colors duration-300"
      style={{ color: STATUS_COLORS[status] }}
    />
  );
}

export function StatusBadge({ status }: { status: MachineStatus }) {
  const { label, icon: Icon } = STATUS[status];
  const c = STATUS_COLORS[status];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium text-ink transition-colors duration-300"
      style={{ background: `${c}26` }}
    >
      <Icon size={12} aria-hidden style={{ color: c }} />
      {label}
    </span>
  );
}

/** Automatic doors: icon and word, never colour alone. */
export const DOOR_STATUS: Record<DoorState, { label: string; icon: LucideIcon; color: string }> = {
  CLOSED: { label: 'Closed', icon: DoorClosed, color: '#94a3b8' },
  OPENING: { label: 'Opening', icon: ArrowUpFromLine, color: '#f2a516' },
  OPEN: { label: 'Open', icon: DoorOpen, color: '#22c55e' },
  CLOSING: { label: 'Closing', icon: ArrowDownToLine, color: '#f2a516' },
  BLOCKED: { label: 'Held open', icon: Hand, color: '#f2a516' },
  FAULT: { label: 'Fault', icon: OctagonAlert, color: '#ef4444' },
};

export function DoorBadge({ state }: { state: DoorState }) {
  const { label, icon: Icon, color } = DOOR_STATUS[state];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium text-ink transition-colors duration-300"
      style={{ background: `${color}26` }}
    >
      <Icon size={12} aria-hidden style={{ color }} />
      {label}
    </span>
  );
}

// ---- controls

type Side = 'top' | 'bottom' | 'left' | 'right';

/** Shows a word or two on hover and on keyboard focus. */
export function Tip({ label, side = 'top', children }: { label: string; side?: Side; children: ReactNode }) {
  return (
    <span className="has-tip relative inline-flex">
      {children}
      <span aria-hidden className={`tip tip-${side}`}>
        {label}
      </span>
    </span>
  );
}

const iconButton = (on: boolean) =>
  `grid size-9 place-items-center rounded-lg transition-colors duration-150 disabled:opacity-35 ${on ? 'bg-accent/15 text-accent' : 'text-ink-2 enabled:hover:bg-white/8 enabled:hover:text-ink'}`;

export function IconButton({
  label,
  icon: Icon,
  on,
  side,
  ...p
}: {
  label: string;
  icon: LucideIcon;
  /** For a switch: whether it is on. */
  on?: boolean;
  side?: Side;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <Tip label={label} {...(side && { side })}>
      <button
        type="button"
        aria-label={label}
        {...(on !== undefined && { 'aria-pressed': on })}
        className={iconButton(on ?? false)}
        {...p}
      >
        <Icon size={18} aria-hidden />
      </button>
    </Tip>
  );
}

/** A button that opens a small panel next to it. */
export function Popover({
  label,
  icon: Icon,
  side = 'top',
  on = false,
  children,
}: {
  label: string;
  icon: LucideIcon;
  side?: 'top' | 'bottom';
  on?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  const close = () => {
    setOpen(false);
    root.current?.querySelector('button')?.focus();
  };
  return (
    <div
      ref={root}
      className="relative"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        e.stopPropagation();
        close();
      }}
    >
      <Tip label={open ? '' : label} side={side}>
        <button
          type="button"
          aria-label={label}
          aria-haspopup="true"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          className={iconButton(open || on)}
          onClick={() => setOpen(!open)}
        >
          <Icon size={18} aria-hidden />
        </button>
      </Tip>
      {open && (
        <div
          id={id}
          data-occluder
          className={`pop absolute left-1/2 z-40 -translate-x-1/2 min-w-36 rounded-xl p-1 ${side === 'top' ? 'bottom-full mb-2' : 'top-full mt-2'}`}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}

/** One of a few. */
export function Choices<T extends string>({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: T | null;
  options: { id: T; label: string }[];
  onPick: (id: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-col">
      {options.map((o) => (
        <button
          key={o.id}
          aria-pressed={value === o.id}
          onClick={() => onPick(o.id)}
          className={`rounded-lg px-3 py-1.5 text-left text-xs whitespace-nowrap ${value === o.id ? 'bg-accent/15 font-semibold text-accent' : 'text-ink-2 hover:bg-white/8 hover:text-ink'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Segments<T extends string | number>({
  label,
  value,
  options,
  onPick,
  disabled = false,
}: {
  label: string;
  value: T | null;
  options: { id: T; label: string; color?: string; icon?: LucideIcon; badge?: number }[];
  onPick: (id: T) => void;
  disabled?: boolean;
}) {
  return (
    <div
      className="flex max-w-full overflow-x-auto rounded-lg bg-white/6 p-0.5"
      role="group"
      aria-label={label}
    >
      {options.map(({ icon: Icon, ...o }) => (
        <button
          key={o.id}
          disabled={disabled}
          aria-pressed={value === o.id}
          onClick={() => onPick(o.id)}
          className={`tnum flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs whitespace-nowrap transition-colors duration-150 disabled:opacity-40 ${value === o.id ? 'bg-accent font-semibold text-slate-950' : 'text-ink-2 hover:text-ink'}`}
        >
          {Icon && <Icon size={14} aria-hidden />}
          {o.color && (
            <i className="size-2 rounded-full ring-1 ring-black/30" style={{ background: o.color }} />
          )}
          {o.label}
          {o.badge ? <span className="tnum opacity-70">{o.badge}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Switch({
  label,
  on,
  onChange,
}: {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="flex items-center gap-2 text-xs font-medium"
    >
      <span
        className={`flex h-4.5 w-8 items-center rounded-full p-0.5 transition-colors ${on ? 'bg-accent' : 'bg-line'}`}
      >
        <i className={`size-3.5 rounded-full bg-white transition-transform ${on ? 'translate-x-3.5' : ''}`} />
      </span>
      {label}
    </button>
  );
}

/** An explanation for those who want one. */
export function Hint({ children, side = 'bottom' }: { children: string; side?: Side }) {
  return (
    <span className="has-tip relative inline-flex">
      <button type="button" aria-label={children} className="rounded-full p-0.5 text-ink-3 hover:text-ink">
        <InfoIcon size={14} aria-hidden />
      </button>
      <span aria-hidden className={`tip tip-wide tip-${side}`}>
        {children}
      </span>
    </span>
  );
}

export const SEVERITY_COLOR: Record<Severity, string> = {
  CRITICAL: '#ef4444',
  WARNING: '#f59e0b',
  INFO: '#338ced',
};

export function SeverityBadge({ severity }: { severity: Severity }) {
  const c = SEVERITY_COLOR[severity];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[11px] font-semibold text-ink"
      style={{ background: `${c}26` }}
    >
      <i className="size-2 rotate-45" style={{ background: c }} />
      {severity[0] + severity.slice(1).toLowerCase()}
    </span>
  );
}

export function Card({
  title,
  hint,
  right,
  children,
  className = '',
}: {
  title?: ReactNode;
  hint?: string | undefined;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`min-w-0 rounded-xl border border-line bg-panel p-4 ${className}`}>
      {(title || right) && (
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1 text-sm font-semibold">
            {title}
            {hint && <Hint>{hint}</Hint>}
          </h3>
          {right}
        </header>
      )}
      {children}
    </section>
  );
}

export function Stat({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: 'ok' | 'warn' | 'crit' | undefined;
}) {
  const color =
    tone === 'ok'
      ? 'text-emerald-400'
      : tone === 'warn'
        ? 'text-amber-400'
        : tone === 'crit'
          ? 'text-red-400'
          : 'text-ink';
  return (
    <div className="rounded-lg border border-line bg-panel-2/60 px-3 py-2">
      <div className="text-[11px] text-ink-3">{label}</div>
      <div className={`tnum text-lg leading-tight font-semibold ${color}`}>{value}</div>
      {sub && <div className="tnum text-[11px] text-ink-3">{sub}</div>}
    </div>
  );
}

export function Meter({
  value,
  color = '#338ced',
  label,
}: {
  value: number;
  color?: string;
  label?: string;
}) {
  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-[#1d2940]"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
    >
      <div
        className="h-full rounded-full transition-[width] duration-500"
        style={{ width: `${Math.min(100, Math.max(0, value * 100))}%`, background: color }}
      />
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-xs text-ink-3">{children}</p>;
}

export const oeeTone = (v: number): 'ok' | 'warn' | 'crit' => (v >= 0.8 ? 'ok' : v >= 0.6 ? 'warn' : 'crit');

/** Shared frame for the full-page modules, with the other pages of the section. */
export function Page({
  title,
  hint,
  right,
  children,
}: {
  title: string;
  hint?: string;
  right?: ReactNode;
  children?: ReactNode;
}) {
  const module = useUi((s) => s.module);
  const setModule = useUi((s) => s.setModule);
  const section = sectionOf(module);
  const tabs = section.id !== 'more' && section.pages.length > 1;
  return (
    <div className="h-full overflow-y-auto px-5 py-4">
      <div className="mx-auto max-w-[1500px]">
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex max-w-full flex-wrap items-center gap-3">
            <h2 className={tabs ? 'sr-only' : 'text-lg font-semibold'}>{title}</h2>
            {tabs && (
              <Segments label={section.label} value={module} options={section.pages} onPick={setModule} />
            )}
            {hint && <Hint>{hint}</Hint>}
          </div>
          {right && <div className="flex max-w-full flex-wrap items-center gap-2">{right}</div>}
        </header>
        {children}
      </div>
    </div>
  );
}

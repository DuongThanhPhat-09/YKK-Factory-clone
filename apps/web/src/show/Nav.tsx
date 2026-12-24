import { ChartNoAxesColumn, Factory, type LucideIcon, Settings2, Warehouse, Waypoints } from 'lucide-react';
import { useT } from '../i18n';
import { type ModuleId, useUi } from '../store/ui';

export const PAGES: { id: ModuleId; label: string; icon: LucideIcon }[] = [
  { id: 'twin', label: 'Factory', icon: Factory },
  { id: 'process', label: 'Processes', icon: Waypoints },
  { id: 'warehouse', label: 'Warehouse', icon: Warehouse },
  { id: 'today', label: 'Today', icon: ChartNoAxesColumn },
  { id: 'settings', label: 'Settings', icon: Settings2 },
];

export function Nav() {
  const t = useT();
  const module = useUi((s) => s.module);
  const setModule = useUi((s) => s.setModule);
  return (
    <nav
      aria-label={t('Main')}
      className="z-30 flex shrink-0 gap-1 border-t border-line bg-[#0b1220] px-1.5 py-1 md:w-[76px] md:flex-col md:border-t-0 md:border-r md:py-2"
    >
      {PAGES.map((p) => (
        <button
          key={p.id}
          aria-current={module === p.id ? 'page' : undefined}
          onClick={() => setModule(p.id)}
          className={`flex w-full flex-1 flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-medium transition-colors duration-150 md:flex-none md:py-2.5 ${module === p.id ? 'bg-accent/12 text-accent' : 'text-ink-3 hover:bg-white/5 hover:text-ink'}`}
        >
          <p.icon size={20} aria-hidden /> {t(p.label)}
        </button>
      ))}
    </nav>
  );
}

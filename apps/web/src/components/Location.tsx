import { buildingById, BUILDINGS, departmentById, machineById } from '@twin/shared';
import { ChevronRight, House, LogOut, PanelLeft } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { useT } from '../i18n';
import { useUi } from '../store/ui';
import { Tip } from './ui';

export const FLOORS = BUILDINGS.flatMap((b) =>
  b.floors.map((f) => ({
    id: f.id,
    label: b.floors.length > 1 ? `${b.name} · ${f.name}` : b.name,
  })),
);

/** Where one is, and the way to somewhere else. */
export function Location({
  explorer,
  setExplorer,
}: {
  explorer: boolean;
  setExplorer: (on: boolean) => void;
}) {
  const t = useT();
  const { building, entered, floorId, departmentId, machineId, overview, selectBuilding, leave } = useUi();
  const { setFloor, enter, selectDepartment, clearMachine } = useUi();
  const b = building ? buildingById.get(building)! : null;
  const step = (on: boolean) =>
    `rounded-md px-2 py-1 whitespace-nowrap transition-colors pointer-coarse:min-h-9 ${on ? 'font-semibold text-ink' : 'text-ink-2 hover:bg-white/8 hover:text-ink'}`;
  const arrow = <ChevronRight size={12} aria-hidden className="shrink-0 text-ink-3" />;
  const trail: ReactNode[] = [];
  if (b) {
    trail.push(
      <button className={step(!entered)} onClick={() => selectBuilding(b.id)}>
        {t(b.name)}
      </button>,
    );
    if (b.floors.length > 1)
      trail.push(
        <span role="group" aria-label={t('Floor')} className="flex rounded-md bg-white/6 p-0.5">
          {b.floors.map((f) => (
            <button
              key={f.id}
              aria-pressed={floorId === f.id}
              onClick={() => (entered ? setFloor(f.id) : enter(b.id, f.id))}
              className={`rounded px-2 py-0.5 whitespace-nowrap pointer-coarse:min-h-8 ${floorId === f.id ? 'bg-accent font-semibold text-slate-950' : 'text-ink-2 hover:text-ink'}`}
            >
              {t(f.name)}
            </button>
          ))}
        </span>,
      );
    if (departmentId)
      trail.push(
        <button className={step(!machineId)} onClick={() => selectDepartment(departmentId)}>
          {t(departmentById.get(departmentId)!.short)}
        </button>,
      );
    if (machineId)
      trail.push(
        <button className={`${step(true)} hidden font-mono lg:block`} onClick={clearMachine}>
          {machineById.get(machineId)!.id}
        </button>,
      );
  }
  return (
    <nav
      aria-label={t('Location')}
      data-occluder
      className="glass pointer-events-auto flex items-center gap-0.5 rounded-xl p-1 text-xs"
    >
      <Tip label={t(explorer ? 'Hide list' : 'Browse')} side="bottom">
        <button
          aria-label={t('Browse the factory')}
          aria-expanded={explorer}
          onClick={() => setExplorer(!explorer)}
          className={`grid size-7 place-items-center pointer-coarse:size-9 rounded-lg ${explorer ? 'bg-accent/15 text-accent' : 'text-ink-2 hover:bg-white/8 hover:text-ink'}`}
        >
          <PanelLeft size={16} aria-hidden />
        </button>
      </Tip>
      <Tip label={t('Whole site')} side="bottom">
        <button
          aria-label={t('Whole site')}
          onClick={overview}
          className={`grid size-7 place-items-center pointer-coarse:size-9 rounded-lg ${b ? 'text-ink-2 hover:bg-white/8 hover:text-ink' : 'text-accent'}`}
        >
          <House size={16} aria-hidden />
        </button>
      </Tip>
      {!b &&
        BUILDINGS.map((x) => (
          <button key={x.id} className={step(false)} onClick={() => selectBuilding(x.id)}>
            {t(x.name)}
          </button>
        ))}
      {trail.map((x, i) => (
        <Fragment key={i}>
          {arrow}
          {x}
        </Fragment>
      ))}
      {entered && (
        <Tip label={t('Leave building')} side="bottom">
          <button
            aria-label={t('Leave building')}
            onClick={leave}
            className="grid size-7 place-items-center pointer-coarse:size-9 rounded-lg text-ink-2 hover:bg-white/8 hover:text-ink"
          >
            <LogOut size={15} aria-hidden />
          </button>
        </Tip>
      )}
    </nav>
  );
}

import { buildingById, type BuildingId, departmentById, machineById } from '@twin/shared';
import { useTour } from './tour';
import { type ModuleId, useUi } from './ui';

/**
 * Where one is, kept in the address after the #, so that a place can be sent to somebody, survives loading the page
 * again, and the browser's back button leads to the place before. It is after the # because the page is a plain file:
 * a server would look for a file of any other name.
 *
 * #F2 a building, #F2-2 a floor, #WVG a department, #WVG-03 a machine, #processes a page. Nothing: the whole site.
 */
const PAGES: Record<Exclude<ModuleId, 'twin'>, string> = {
  process: 'processes',
  warehouse: 'warehouse',
  today: 'today',
  settings: 'settings',
};

type Where = Pick<
  ReturnType<typeof useUi.getState>,
  'module' | 'machineId' | 'departmentId' | 'entered' | 'floorId' | 'building'
>;

export function placeOf(s: Where): string {
  if (s.module !== 'twin') return PAGES[s.module];
  return s.machineId ?? s.departmentId ?? (s.entered ? s.floorId : s.building) ?? '';
}

/** Goes to a place. Anything that is not one leads to the whole site. */
export function goTo(place: string): void {
  const ui = useUi.getState();
  const page = (Object.keys(PAGES) as (keyof typeof PAGES)[]).find((id) => PAGES[id] === place.toLowerCase());
  if (page) return ui.setModule(page);
  const id = place.toUpperCase();
  const floor = [...buildingById.values()].flatMap((b) => b.floors).find((f) => f.id === id);
  if (machineById.has(id)) ui.selectMachine(id);
  else if (departmentById.has(id)) ui.selectDepartment(id);
  else if (floor) ui.enter(floor.buildingId, floor.id);
  else if (buildingById.has(id as BuildingId)) ui.selectBuilding(id as BuildingId);
  else ui.overview();
}

/** What the address says, which may be anything: it is only ever compared with places. */
const here = () => location.hash.slice(1);

/** Keeps the address and the place together, in both directions. Returns a function that ends it. */
export function followPlace(): () => void {
  const asked = here();
  if (asked) goTo(asked);
  const write = (how: 'pushState' | 'replaceState') => {
    // The tour passes through many places, none of which somebody chose.
    if (useTour.getState().state !== 'off') return;
    const place = placeOf(useUi.getState());
    if (place !== here()) history[how](null, '', place ? `#${place}` : location.pathname + location.search);
  };
  // An address that is not a place gives way to the one it led to.
  write('replaceState');
  const back = () => {
    if (here() === placeOf(useUi.getState())) return;
    useTour.getState().end();
    goTo(here());
    write('replaceState');
  };
  const ends = [useUi.subscribe(() => write('pushState')), useTour.subscribe(() => write('replaceState'))];
  window.addEventListener('popstate', back);
  window.addEventListener('hashchange', back);
  return () => {
    ends.forEach((end) => end());
    window.removeEventListener('popstate', back);
    window.removeEventListener('hashchange', back);
  };
}

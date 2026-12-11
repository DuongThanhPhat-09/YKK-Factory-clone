import {
  buildingById,
  BUILDINGS,
  departmentById,
  DISCLAIMER,
  MACHINE_STATUSES,
  machineById,
} from '@twin/shared';
import {
  Box,
  ChevronRight,
  Gauge,
  Grid2x2,
  House,
  Layers,
  LogOut,
  PanelLeft,
  RotateCcw,
  SquareDashed,
  Sun,
  Tag,
  TriangleAlert,
  Workflow,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { Fragment, type ReactNode, useEffect, useState } from 'react';
import { useLive } from '../store/live';
import { LIGHTING_PRESETS, type LightingPreset, QUALITIES, type Quality, useUi } from '../store/ui';
import { ContextPanel } from './ContextPanel';
import { Explorer } from './Explorer';
import { MaterialFlow } from './MaterialFlow';
import { Choices, IconButton, Popover, STATUS, StatusIcon, Tip, title } from './ui';

/** Where one is, and the way to somewhere else. */
function Location({ explorer, setExplorer }: { explorer: boolean; setExplorer: (on: boolean) => void }) {
  const { building, entered, floorId, departmentId, machineId, overview, selectBuilding, leave } = useUi();
  const { setFloor, enter, selectDepartment, clearMachine } = useUi();
  const b = building ? buildingById.get(building)! : null;
  const step = (on: boolean) =>
    `rounded-md px-2 py-1 whitespace-nowrap transition-colors ${on ? 'font-semibold text-ink' : 'text-ink-2 hover:bg-white/8 hover:text-ink'}`;
  const arrow = <ChevronRight size={12} aria-hidden className="shrink-0 text-ink-3" />;
  const trail: ReactNode[] = [];
  if (b) {
    trail.push(
      <button className={step(!entered)} onClick={() => selectBuilding(b.id)}>
        {b.name}
      </button>,
    );
    if (b.floors.length > 1)
      trail.push(
        <span role="group" aria-label="Floor" className="flex rounded-md bg-white/6 p-0.5">
          {b.floors.map((f) => (
            <button
              key={f.id}
              aria-pressed={floorId === f.id}
              onClick={() => (entered ? setFloor(f.id) : enter(b.id, f.id))}
              className={`rounded px-2 py-0.5 whitespace-nowrap ${floorId === f.id ? 'bg-accent font-semibold text-slate-950' : 'text-ink-2 hover:text-ink'}`}
            >
              {f.name}
            </button>
          ))}
        </span>,
      );
    if (departmentId)
      trail.push(
        <button className={step(!machineId)} onClick={() => selectDepartment(departmentId)}>
          {departmentById.get(departmentId)!.short}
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
      aria-label="Location"
      data-occluder
      className="glass pointer-events-auto flex items-center gap-0.5 rounded-xl p-1 text-xs"
    >
      <Tip label={explorer ? 'Hide list' : 'Browse'} side="bottom">
        <button
          aria-label="Browse the factory"
          aria-expanded={explorer}
          onClick={() => setExplorer(!explorer)}
          className={`grid size-7 place-items-center rounded-lg ${explorer ? 'bg-accent/15 text-accent' : 'text-ink-2 hover:bg-white/8 hover:text-ink'}`}
        >
          <PanelLeft size={16} aria-hidden />
        </button>
      </Tip>
      <Tip label="Whole site" side="bottom">
        <button
          aria-label="Whole site"
          onClick={overview}
          className={`grid size-7 place-items-center rounded-lg ${b ? 'text-ink-2 hover:bg-white/8 hover:text-ink' : 'text-accent'}`}
        >
          <House size={16} aria-hidden />
        </button>
      </Tip>
      {!b &&
        BUILDINGS.map((x) => (
          <button key={x.id} className={step(false)} onClick={() => selectBuilding(x.id)}>
            {x.name}
          </button>
        ))}
      {trail.map((x, i) => (
        <Fragment key={i}>
          {arrow}
          {x}
        </Fragment>
      ))}
      {entered && (
        <Tip label="Leave building" side="bottom">
          <button
            aria-label="Leave building"
            onClick={leave}
            className="grid size-7 place-items-center rounded-lg text-ink-2 hover:bg-white/8 hover:text-ink"
          >
            <LogOut size={15} aria-hidden />
          </button>
        </Tip>
      )}
    </nav>
  );
}

/** Machines by status. */
function Legend() {
  const counts = useLive((s) => {
    const c: Record<string, number> = {};
    for (const m of Object.values(s.live?.machines ?? {})) c[m.status] = (c[m.status] ?? 0) + 1;
    return MACHINE_STATUSES.map((x) => c[x] ?? 0).join();
  }).split(',');
  return (
    <ul
      aria-label="Machines by status"
      data-occluder
      className="glass pointer-events-auto hidden items-center gap-2.5 rounded-xl px-3 py-2 text-xs lg:flex"
    >
      {MACHINE_STATUSES.map((s, i) => (
        <li key={s} className={counts[i] === '0' ? 'opacity-45' : ''}>
          <Tip label={STATUS[s].label}>
            <span className="tnum flex items-center gap-1">
              <StatusIcon status={s} size={13} /> {counts[i]}
            </span>
          </Tip>
        </li>
      ))}
    </ul>
  );
}

const rule = <span aria-hidden className="mx-0.5 h-5 w-px bg-line" />;
const FLOORS = BUILDINGS.flatMap((b) =>
  b.floors.map((f) => ({
    id: f.id,
    label: b.floors.length > 1 ? `${b.name} · ${f.name}` : b.name,
  })),
);

function Toolbar() {
  const ui = useUi();
  const { preset, entered, building, floorId, showShell, showFlow, showBottlenecks, showLabels } = ui;
  const { setPreset, resetView, toggle, enter, setLighting, setQuality, lighting, quality } = ui;
  const cutaway = () => {
    if (entered) toggle('showShell');
    else if (building) enter(building);
  };
  return (
    <div
      role="toolbar"
      aria-label="3D view"
      data-occluder
      className="glass pointer-events-auto flex items-center rounded-xl p-1"
    >
      <IconButton label="Reset camera" icon={RotateCcw} onClick={resetView} />
      <IconButton label="Top view" icon={Grid2x2} on={preset === 'top'} onClick={() => setPreset('top')} />
      <IconButton label="Isometric view" icon={Box} on={preset === 'iso'} onClick={() => setPreset('iso')} />
      {rule}
      <Popover label="Floor" icon={Layers} on={entered !== null}>
        {(close) => (
          <Choices
            label="Floor"
            value={floorId}
            options={FLOORS}
            onPick={(id) => {
              enter(id.slice(0, 2) as 'F1', id);
              close();
            }}
          />
        )}
      </Popover>
      <IconButton
        label="Building cutaway"
        icon={SquareDashed}
        on={entered !== null && showShell}
        disabled={!building}
        onClick={cutaway}
      />
      {rule}
      <IconButton label="Material flow" icon={Workflow} on={showFlow} onClick={() => toggle('showFlow')} />
      <IconButton
        label="Bottlenecks"
        icon={TriangleAlert}
        on={showBottlenecks}
        onClick={() => toggle('showBottlenecks')}
      />
      <IconButton label="Labels" icon={Tag} on={showLabels} onClick={() => toggle('showLabels')} />
      {rule}
      <Popover label="Lighting" icon={Sun}>
        {(close) => (
          <Choices<LightingPreset>
            label="Lighting"
            value={lighting}
            options={LIGHTING_PRESETS.map((id) => ({ id, label: title(id) }))}
            onPick={(id) => {
              setLighting(id);
              close();
            }}
          />
        )}
      </Popover>
      <Popover label="Graphics quality" icon={Gauge}>
        {(close) => (
          <Choices<Quality>
            label="Graphics quality"
            value={quality}
            options={QUALITIES.map((id) => ({ id, label: title(id) }))}
            onPick={(id) => {
              setQuality(id);
              close();
            }}
          />
        )}
      </Popover>
    </div>
  );
}

/** Everything that floats over the 3D view. The view comes first: nothing here stays open unless it is wanted. */
export function TwinOverlay() {
  const [explorer, setExplorer] = useState(false);
  const showFlow = useUi((s) => s.showFlow);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) useUi.getState().back();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
}

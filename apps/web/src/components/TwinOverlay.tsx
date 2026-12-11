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
}

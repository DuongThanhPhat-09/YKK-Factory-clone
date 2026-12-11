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
}

import {
  type BuildingId,
  buildingById,
  departmentById,
  doorById,
  DOORS,
  machineById,
  materialById,
} from '@twin/shared';
import { motion } from 'framer-motion';
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  DoorOpen,
  OctagonAlert,
  RotateCw,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { api, command } from '../api';
import { useLive } from '../store/live';
import { useTrace } from '../store/trace';
import { useUi } from '../store/ui';
import { BatchStatusBadge, quantityOf, showIn3d } from './batch';
import { BatchDetails } from './BatchInspector';
import { MachineDetails, ScopeDetails } from './Inspector';
import { Button, DoorBadge, num, oeeTone, pct, SEVERITY_COLOR, StatusBadge } from './ui';

const TONE = { ok: 'text-emerald-400', warn: 'text-amber-400', crit: 'text-red-400' } as const;

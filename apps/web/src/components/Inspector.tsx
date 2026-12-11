import {
  type BuildingId,
  buildingById,
  departmentById,
  formatSimTime,
  type KpiSet,
  LINES,
  type MachineDetailDto,
  type MachineLive,
  type MachineStatus,
  machineById,
  materialById,
  PROFILES,
  warehouseById,
} from '@twin/shared';
import {
  Activity,
  BarChart3,
  CalendarClock,
  CircleAlert,
  Flame,
  History,
  LayoutGrid,
  RotateCw,
  TriangleAlert,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import { api, command, useResource } from '../api';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';
import { BatchChip, FLOW_STATE } from './batch';
import { TimeChart } from './charts';
import {
  Button,
  duration,
  Empty,
  Meter,
  num,
  oeeTone,
  pct,
  rate,
  SeverityBadge,
  Stat,
  StatusBadge,
} from './ui';

// ------------------------------------------------------------------ machine

const TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'sensors', label: 'Sensors', icon: Activity },
  { id: 'production', label: 'Production', icon: BarChart3 },
  { id: 'alarms', label: 'Alarms', icon: CircleAlert },
  { id: 'maintenance', label: 'Maintenance', icon: Wrench },
  { id: 'history', label: 'History', icon: History },
] as const;
type Tab = (typeof TABS)[number]['id'];
const word = (s: string) => (s[0] + s.slice(1).toLowerCase()).replace('_', ' ');

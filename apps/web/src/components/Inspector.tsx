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

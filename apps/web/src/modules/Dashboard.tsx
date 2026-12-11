import {
  type AnalyticsDto,
  BUILDINGS,
  DEPARTMENTS,
  LINES,
  MACHINE_STATUSES,
  MACHINES,
  STATUS_COLORS,
} from '@twin/shared';
import { Box, ChartLine, Table2 } from 'lucide-react';
import { useState } from 'react';
import { useResource } from '../api';
import { BarList, TimeChart } from '../components/charts';
import {
  Button,
  Card,
  compact,
  duration,
  num,
  oeeTone,
  Page,
  pct,
  Segments,
  Stat,
  STATUS,
  StatusIcon,
} from '../components/ui';
import { useUi } from '../store/ui';

const RANGES = [
  { id: 60, label: '1 h' },
  { id: 240, label: '4 h' },
  { id: 480, label: '8 h' },
  { id: 1440, label: '24 h' },
];

function ScopeSelect() {
  const scope = useUi((s) => s.dashboardScope);
  const open = useUi((s) => s.openDashboard);
}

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

import {
  buildingById,
  BUILDINGS,
  departmentById,
  DISCLAIMER,
  floorHeightOf,
  type LiftLive,
  LIFTS,
  type LogisticsLive,
  machineById,
} from '@twin/shared';
import {
  ArrowDownToLine,
  ArrowUpDown,
  ArrowUpFromLine,
  CirclePause,
  type LucideIcon,
  OctagonX,
  Package,
  Truck,
} from 'lucide-react';
import { BarList } from '../components/charts';
import { Card, Empty, Meter, num, Page, pct } from '../components/ui';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';

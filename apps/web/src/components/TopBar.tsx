import { formatSimTime, MACHINES } from '@twin/shared';
import {
  Bell,
  CircleCheck,
  FlaskConical,
  Gauge,
  type LucideIcon,
  Package,
  Pause,
  Play,
  RotateCcw,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useState } from 'react';
import { api, command } from '../api';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';
import { Button, compact, IconButton, num, Popover, Segments, Tip } from './ui';

export const control = (body: object, done?: string) =>
  command(() => api('/simulation', { method: 'POST', body }), done);

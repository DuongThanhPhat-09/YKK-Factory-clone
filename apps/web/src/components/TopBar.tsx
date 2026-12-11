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

function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="hidden size-8 shrink-0 sm:block" aria-hidden>
      <rect width="32" height="32" rx="7" fill="#0d1a2c" stroke="#21405f" />
      <path
        d="M6 24V14l6 4v-4l6 4v-4l8 5v5z"
        fill="none"
        stroke="#00D4FF"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M10 8.5h12" stroke="#10B981" strokeWidth="2" strokeDasharray="2 2" />
    </svg>
  );
}

import { type DoorState, type MachineStatus, type Severity, STATUS_COLORS } from '@twin/shared';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CircleCheck,
  CirclePause,
  DoorClosed,
  DoorOpen,
  Hand,
  Info as InfoIcon,
  type LucideIcon,
  OctagonAlert,
  OctagonX,
  PowerOff,
  TriangleAlert,
  Wrench,
} from 'lucide-react';
import { type ButtonHTMLAttributes, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { sectionOf } from '../nav';
import { useUi } from '../store/ui';

// ---- formatting

export const title = (word: string) => word[0] + word.slice(1).toLowerCase();
export const pct = (v: number, digits = 1) => `${(v * 100).toFixed(digits)}%`;
export function num(v: number, digits = 0): string {
  return v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

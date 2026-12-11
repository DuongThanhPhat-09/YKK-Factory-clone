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
export function compact(v: number): string {
  return Math.abs(v) >= 10_000 ? `${(v / 1000).toFixed(1)}K` : num(v);
}
export const rate = (v: number, unit: string) => `${num(v, v < 10 ? 2 : v < 100 ? 1 : 0)} ${unit}/min`;

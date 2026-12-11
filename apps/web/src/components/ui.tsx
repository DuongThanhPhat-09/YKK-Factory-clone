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

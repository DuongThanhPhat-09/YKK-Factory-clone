import {
  buildingById,
  BUILDINGS,
  departmentById,
  DISCLAIMER,
  MACHINE_STATUSES,
  machineById,
} from '@twin/shared';
import {
  Box,
  ChevronRight,
  Gauge,
  Grid2x2,
  House,
  Layers,
  LogOut,
  PanelLeft,
  RotateCcw,
  SquareDashed,
  Sun,
  Tag,
  TriangleAlert,
  Workflow,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { Fragment, type ReactNode, useEffect, useState } from 'react';
import { useLive } from '../store/live';
import { LIGHTING_PRESETS, type LightingPreset, QUALITIES, type Quality, useUi } from '../store/ui';
import { ContextPanel } from './ContextPanel';
import { Explorer } from './Explorer';
import { MaterialFlow } from './MaterialFlow';
import { Choices, IconButton, Popover, STATUS, StatusIcon, Tip, title } from './ui';

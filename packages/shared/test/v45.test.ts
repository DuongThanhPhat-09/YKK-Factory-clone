import { describe, expect, it } from 'vitest';
import {
  DOORS,
  flowStateOf,
  HALTED_STATUSES,
  isHalted,
  MACHINE_STATUSES,
  MACHINES,
  STATUS_COLORS,
} from '../src';
import { SimulationEngine } from '../src/engine/engine';

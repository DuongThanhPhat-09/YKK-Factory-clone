// @vitest-environment jsdom
import { MACHINE_STATUSES, MACHINES, STATUS_COLORS } from '@twin/shared';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SimulationEngine } from '../../server/src/engine/engine';

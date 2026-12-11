import { bufferById, BUFFERS, MACHINES, WAREHOUSES } from '@twin/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/engine/engine';
import { generateInsights } from '../src/engine/insights';
import { compareScenario } from '../src/engine/lab';
import { createWarmEngine } from '../src/runtime';

let warm: SimulationEngine;

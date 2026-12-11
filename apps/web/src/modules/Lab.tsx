import {
  departmentById,
  type ScenarioDef,
  type ScenarioResult,
  type ScenarioResultSide,
  SCENARIOS,
} from '@twin/shared';
import { Box, GitCompareArrows, Square } from 'lucide-react';
import { useState } from 'react';
import { api, command } from '../api';
import { SERIES, TimeChart } from '../components/charts';
import { Button, Card, duration, num, Page, pct } from '../components/ui';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';

type Params = Record<string, number | string>;
const defaults = (s: ScenarioDef): Params => Object.fromEntries(s.params.map((p) => [p.key, p.default]));

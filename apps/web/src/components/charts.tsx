import { formatSimTime } from '@twin/shared';
import type { ReactNode } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { compact, num } from './ui';

/** Categorical order validated for colour-vision deficiency on the #111827 panel surface. */
export const SERIES = ['#338ced', '#e76624', '#00a888'] as const;
const GRID = '#1f2b42';
const AXIS = { stroke: '#7486a2', fontSize: 11, tickLine: false, axisLine: { stroke: GRID } } as const;

export interface SeriesDef {
  key: string;
  name: string;
  color?: string;
  dashed?: boolean;
}

const asNumber = (v: unknown) => (typeof v === 'number' ? v : Number(v));

function TooltipBox({
  active,
  payload,
  label,
  format,
  time,
}: {
  active?: boolean;
  payload?: readonly { name?: unknown; value?: unknown; color?: string }[];
  label?: unknown;
  format: (v: number) => string;
  time: (v: number) => string;
}) {
  if (!active || !payload?.length) return null;
}

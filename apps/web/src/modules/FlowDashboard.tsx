import { DEPARTMENTS, type FlowSample, formatSimTime } from '@twin/shared';
import { ChartLine, Table2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useResource } from '../api';
import { BarList, TimeChart } from '../components/charts';
import { Button, Card, compact, duration, Empty, num, Page, Segments, Stat } from '../components/ui';
import { CAUSE } from '../scene/flow/where';
import { useLive } from '../store/live';

const RANGES = [
  { id: 60, label: '1 h' },
  { id: 240, label: '4 h' },
  { id: 480, label: '8 h' },
  { id: 1440, label: '24 h' },
];
const MAKERS = DEPARTMENTS.filter((d) => d.outputStage !== null);

function Tiles() {
  const s = useLive((x) => x.live?.flow.stats);
  if (!s) return null;
}

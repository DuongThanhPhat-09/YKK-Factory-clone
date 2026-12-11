import { DEPARTMENTS, type FlowSample, formatSimTime } from '@twin/shared';
import { ChartLine, Table2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useResource } from '../api';
import { BarList, TimeChart } from '../components/charts';
import { Button, Card, compact, duration, Empty, num, Page, Segments, Stat } from '../components/ui';
import { CAUSE } from '../scene/flow/where';
import { useLive } from '../store/live';

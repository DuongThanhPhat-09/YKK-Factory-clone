import { type BatchDto, formatSimTime, machineById, STAGES } from '@twin/shared';
import { GitBranch } from 'lucide-react';
import { useLive } from '../store/live';
import { useTrace } from '../store/trace';
import { useUi } from '../store/ui';
import { BatchChip, EVENT_LABEL, placeName, productName, quantityOf } from './batch';
import { Button, duration, Empty, Meter, num, pct } from './ui';

import { type BatchDto, formatSimTime, machineById, STAGES } from '@twin/shared';
import { GitBranch } from 'lucide-react';
import { useLive } from '../store/live';
import { useTrace } from '../store/trace';
import { useUi } from '../store/ui';
import { BatchChip, EVENT_LABEL, placeName, productName, quantityOf } from './batch';
import { Button, duration, Empty, Meter, num, pct } from './ui';

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-line/60 py-1.5 text-xs last:border-0">
      <span className="text-ink-3">{k}</span>
      <span className="tnum text-right text-ink">{v}</span>
    </div>
  );
}

const stageName = (id: string | null) => STAGES.find((s) => s.id === id)?.name ?? id;

function Chips({ title, list }: { title: string; list: BatchDto[] }) {
  if (list.length === 0) return null;
}

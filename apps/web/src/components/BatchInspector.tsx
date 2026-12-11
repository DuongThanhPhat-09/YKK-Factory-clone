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
  return (
    <div>
      <div className="mb-1 text-xs font-semibold">
        {title} ({list.length})
      </div>
      <div className="flex flex-wrap gap-1">
        {list.slice(0, 12).map((b) => (
          <BatchChip key={b.id} id={b.id} material={b.material} />
        ))}
      </div>
    </div>
  );
}

/** Everything about one batch: what it is, where it is, where it came from and where it went. */
export function BatchBody({ id }: { id: string }) {
  const detail = useTrace((s) => (s.detail?.batch.id === id ? s.detail : null));
  const error = useTrace((s) => s.error);
  const live = useLive((s) => s.live?.flow.batches.find((b) => b.id === id) ?? null);
  const trip = useLive((s) => s.live?.flow.transports.find((t) => t.batchId === id) ?? null);
  const job = useLive((s) => {
    const at = live?.machineId ? s.live?.flow.machines[live.machineId]?.job : null;
    return at?.batchId === id ? at : null;
  });
  const now = useLive((s) => s.live?.t ?? 0);
  const b = live ?? detail?.batch;
  if (!b) return error ? <Empty>{error}</Empty> : <Empty>Loading…</Empty>;
  const nodes = new Map(detail?.nodes.map((n) => [n.batch.id, n.batch]));
  const linked = (ids: string[] | undefined) => (ids ?? []).flatMap((x) => nodes.get(x) ?? []);
  const parents = linked(detail?.links.filter((l) => l.childId === id).map((l) => l.parentId));
  const children = linked(detail?.links.filter((l) => l.parentId === id).map((l) => l.childId));
  const past = [
    ...new Set(
      (detail?.nodes ?? [])
        .filter((n) => n.level <= 0 && n.batch.stage)
        .sort((x, y) => x.batch.createdAt - y.batch.createdAt)
        .map((n) => stageName(n.batch.stage)),
    ),
  ];
  const progress = trip?.progress ?? job?.progress ?? null;
}

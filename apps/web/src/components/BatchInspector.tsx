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
  return (
    <div className="space-y-3">
      {progress !== null && (
        <div>
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-ink-3">
              {trip
                ? trip.held
                  ? `Held before ${placeName(trip.to)}`
                  : `To ${placeName(trip.to)}`
                : 'Being made'}
            </span>
            <span className="tnum">{pct(progress, 0)}</span>
          </div>
          <Meter value={progress} color={trip?.held ? '#f97316' : '#22d3ee'} label="Progress" />
          {trip?.note && <p className="mt-1 text-[11px] text-amber-300">{trip.note}</p>}
        </div>
      )}
      <div>
        <Row k="Product" v={productName(b.product)} />
        <Row
          k="Quantity"
          v={`${quantityOf(b.quantity, b.unit)} / ${quantityOf(b.initialQuantity, b.unit)}`}
        />
        <Row k="Location" v={b.location} />
        {b.machineId && machineById.has(b.machineId) && (
          <Row
            k="Floor"
            v={machineById.get(b.machineId)!.floorId.replace(/F(\d)-(\d)/, 'Factory $1, floor $2')}
          />
        )}
        {trip && (
          <>
            <Row k="Containers" v={`${trip.containers} · ${trip.delivered} delivered`} />
            <Row k="Transport" v={trip.vehicles.length > 0 ? 'On its way' : 'Waiting'} />
          </>
        )}
        {b.destination && <Row k="Destination" v={placeName(b.destination)} />}
        <Row k="Made by" v={b.stage ? stageName(b.stage) : 'Supplier'} />
        <Row k="Created" v={`${duration(Math.max(0, now - b.createdAt))} ago`} />
        {b.rejected > 0 && <Row k="Rejected" v={quantityOf(b.rejected, b.unit)} />}
        {detail?.quality && (
          <Row k="Inspection" v={`${num(detail.quality.good)} / ${num(detail.quality.inspected)} passed`} />
        )}
      </div>
      {past.length > 0 && (
        <p className="text-[11px] text-ink-2">
          <span className="text-ink-3">Done: </span>
          {past.join(', ')}
        </p>
      )}
      {detail && detail.nextStages.length > 0 && b.status !== 'REJECTED' && (
        <Row k="Next" v={detail.nextStages[0]} />
      )}
      {detail && detail.nextStages.length > 1 && b.status !== 'REJECTED' && (
        <p className="text-[11px] text-ink-3">Then: {detail.nextStages.slice(1).join(' → ')}</p>
      )}
      <Chips title="Made from" list={parents} />
      <Chips title="Went into" list={children} />
      <div>
        <div className="mb-1 text-xs font-semibold">History</div>
        {detail?.history.length ? (
          <ol className="space-y-1 border-l border-line pl-3 text-[11px]">
            {detail.history.slice(-30).map((e) => (
              <li key={e.id}>
                <span className="tnum text-ink-3">{formatSimTime(e.simMinute)}</span>{' '}
                <b className="font-medium">{EVENT_LABEL[e.type]}</b>
                {e.quantity !== null && e.unit && (
                  <span className="text-ink-2">, {quantityOf(e.quantity, e.unit)}</span>
                )}
                {e.machineId && <div className="text-ink-3">{placeName(e.machineId)}</div>}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-[11px] text-ink-3">No events</p>
        )}
      </div>
    </div>
  );
}

export function BatchDetails({ id }: { id: string }) {
  const setModule = useUi((s) => s.setModule);
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <BatchBody id={id} />
      </div>
      <div className="border-t border-line p-2.5">
        <Button className="w-full" onClick={() => setModule('batches')}>
          <GitBranch size={14} aria-hidden /> Trace
        </Button>
      </div>
    </>
  );
}

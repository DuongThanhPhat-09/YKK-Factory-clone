import {
  type BatchDto,
  type BatchStatus,
  DEPARTMENTS,
  departmentById,
  type FlowEventType,
  type FlowState,
  machineById,
  materialById,
  MATERIALS,
  type MaterialType,
  PRODUCTS,
} from '@twin/shared';
import { CATEGORY, categoryColor, type FlowFilter } from '../scene/flow/where';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';

export const FLOW_STATE: Record<FlowState, string> = {
  IDLE: 'Idle',
  WAITING_FOR_MATERIAL: 'Waiting for material',
  PROCESSING: 'Processing',
  BLOCKED: 'Output full',
  PAUSED: 'Paused',
  FAULT: 'Fault',
  MAINTENANCE: 'Maintenance',
  OFFLINE: 'Offline',
};

export const BATCH_STATUS: Record<BatchStatus, { label: string; color: string }> = {
  IN_STORAGE: { label: 'In storage', color: '#7486a2' },
  WAITING: { label: 'Waiting', color: CATEGORY.waiting },
  IN_TRANSIT: { label: 'In transit', color: CATEGORY.raw },
  PROCESSING: { label: 'Processing', color: CATEGORY.intermediate },
  COMPLETED: { label: 'Done', color: '#7486a2' },
  REJECTED: { label: 'Rejected', color: CATEGORY.rejected },
  BLOCKED: { label: 'Blocked', color: CATEGORY.waiting },
};

export const EVENT_LABEL: Record<FlowEventType, string> = {
  MATERIAL_RECEIVED: 'Material received',
  MATERIAL_RESERVED: 'Material reserved',
  TRANSPORT_STARTED: 'Transport started',
  TRANSPORT_COMPLETED: 'Transport completed',
  PROCESS_STARTED: 'Process started',
  PROCESS_COMPLETED: 'Process completed',
  MATERIAL_CONSUMED: 'Material consumed',
  MATERIAL_PRODUCED: 'Material produced',
  QUALITY_REJECTED: 'Rejected at inspection',
  MACHINE_BLOCKED: 'Machine blocked',
  MACHINE_RECOVERED: 'Machine recovered',
  INVENTORY_SHORTAGE: 'Inventory shortage',
  TRANSPORT_BLOCKED: 'Transport blocked',
};

export const productName = (id: string | null) => PRODUCTS.find((p) => p.id === id)?.name ?? 'All';
export const placeName = (id: string | null) =>
  id === 'DOCK' ? 'Shipping dock' : id ? (machineById.get(id)?.name ?? id) : '';
export const quantityOf = (q: number, unit: string) =>
  `${q.toLocaleString('en-US', { maximumFractionDigits: unit === 'kg' ? 1 : 0 })} ${unit}`;

export function BatchStatusBadge({ status }: { status: BatchStatus }) {
  const s = BATCH_STATUS[status];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-ink"
      style={{ background: `${s.color}26` }}
    >
      <i className="size-2 rounded-full" style={{ background: s.color }} />
      {s.label}
    </span>
  );
}

/** A batch id that opens the batch. */
export function BatchChip({ id, material }: { id: string; material?: MaterialType | undefined }) {
  const select = useUi((s) => s.selectBatch);
  return (
    <button
      onClick={() => select(id)}
      className="inline-flex items-center gap-1 rounded bg-panel-2 px-1.5 py-0.5 font-mono text-[10px] text-ink-2 hover:text-accent"
      title={`Open ${id}`}
    >
      {material && (
        <i className="size-2 rounded-sm" style={{ background: categoryColor(material, 'PROCESSING') }} />
      )}
      {material && <span className="font-sans">{materialById.get(material)!.name}</span>}
      {id.replace(/^BATCH-\d+-/, '#')}
    </button>
  );
}

/** Moves the 3D view to a batch: to the floor it is on, or out to the whole complex while it is between floors. */
export function showIn3d(b: BatchDto): void {
  const trip = useLive.getState().live?.flow.transports.find((t) => t.batchId === b.id);
  const at = trip
    ? trip.mode === 'CART'
      ? trip.to
      : null
    : b.status === 'WAITING' && b.destination
      ? null
      : b.machineId;
  useUi.getState().showBatch(b.id, at);
}

const select = 'field py-1 text-xs';

/** Filters shared by the 3D view and the batch list. */
export function FlowFilters({ search = true }: { search?: boolean }) {
  const f = useUi((s) => s.flowFilter);
  const set = useUi((s) => s.setFlowFilter);
  const pick = <K extends keyof FlowFilter>(key: K, label: string, options: [string, string][]) => (
    <select
      aria-label={label}
      className={select}
      value={f[key] ?? ''}
      onChange={(e) => set({ [key]: e.target.value || null })}
    >
      <option value="">{label}</option>
      {options.map(([v, name]) => (
        <option key={v} value={v}>
          {name}
        </option>
      ))}
    </select>
  );
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {search && (
        <input
          aria-label="Batch ID"
          placeholder="Batch ID"
          className={`${select} w-28`}
          value={f.search}
          onChange={(e) => set({ search: e.target.value })}
        />
      )}
      {pick(
        'product',
        'Product',
        PRODUCTS.map((p) => [p.id, p.name]),
      )}
      {pick(
        'departmentId',
        'Department',
        DEPARTMENTS.map((d) => [d.id, d.name]),
      )}
      {pick(
        'material',
        'Material',
        MATERIALS.map((m) => [m.id, m.name]),
      )}
      {pick(
        'status',
        'Status',
        (Object.keys(BATCH_STATUS) as BatchStatus[])
          .filter((s) => s !== 'COMPLETED')
          .map((s) => [s, BATCH_STATUS[s].label]),
      )}
      {Object.values(f).some(Boolean) && (
        <button
          className="text-[11px] text-accent"
          onClick={() => set({ product: null, departmentId: null, material: null, status: null, search: '' })}
        >
          Clear
        </button>
      )}
    </div>
  );
}

export const CATEGORY_LEGEND: [string, string][] = [
  [CATEGORY.raw, 'Raw'],
  [CATEGORY.intermediate, 'Intermediate'],
  [CATEGORY.finished, 'Finished'],
  [CATEGORY.waiting, 'Waiting'],
  [CATEGORY.rejected, 'Rejected'],
];

export const departmentName = (id: string | null) => (id ? (departmentById.get(id)?.name ?? id) : '');

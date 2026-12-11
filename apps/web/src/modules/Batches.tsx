import { type BatchDto, type BatchPage, formatSimTime, materialById } from '@twin/shared';
import { Crosshair } from 'lucide-react';
import { useState } from 'react';
import { useResource } from '../api';
import { BatchBody } from '../components/BatchInspector';
import { BatchStatusBadge, FlowFilters, productName, quantityOf, showIn3d } from '../components/batch';
import { TraceGraph } from '../components/TraceGraph';
import { Button, Card, Empty, num, Page } from '../components/ui';
import { categoryColor } from '../scene/flow/where';
import { useTrace } from '../store/trace';
import { useUi } from '../store/ui';

const head = 'px-2 py-1.5 text-left font-medium';
const cell = 'px-2 py-1.5';

function Batches() {
  const f = useUi((s) => s.flowFilter);
  const id = useUi((s) => s.batchId);
  const select = useUi((s) => s.selectBatch);
  const [all, setAll] = useState(false);
  const query = new URLSearchParams({ limit: '100' });
  if (f.search) query.set('search', f.search);
  if (f.status) query.set('status', f.status);
  if (f.material) query.set('material', f.material);
  if (f.product) query.set('product', f.product);
  if (f.departmentId) query.set('departmentId', f.departmentId);
  if (all) query.set('all', 'true');
  const { data, error } = useResource<BatchPage>(`/batches?${query.toString()}`, 4000);
  const detail = useTrace((s) => (s.detail?.batch.id === id ? s.detail : null));
  return (
    <div className={`grid gap-4 ${id ? 'xl:grid-cols-[minmax(0,1fr)_380px]' : ''}`}>
      <div className="min-w-0 space-y-4">
        {detail && (
          <Card title="Trace" hint="Raw material on the left, what it became on the right.">
            <TraceGraph detail={detail} />
          </Card>
        )}
        <Card
          title={data ? `${num(data.total)} batches` : 'Batches'}
          right={
            <label className="flex items-center gap-1.5 text-xs text-ink-2">
              <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
              Finished
            </label>
          }
        >
          <div className="mb-3">
            <FlowFilters />
          </div>
          {error && <p className="text-xs text-amber-300">{error}</p>}
          <div className="max-h-[520px] overflow-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-panel text-ink-3">
                <tr>
                  {['Batch', 'Material', 'Product', 'Quantity', 'Location', 'Status', 'Created'].map((h) => (
                    <th key={h} className={head}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data?.batches.map((b) => (
                  <Line key={b.id} b={b} on={b.id === id} select={select} />
                ))}
              </tbody>
            </table>
            {data?.batches.length === 0 && <Empty>No match</Empty>}
          </div>
        </Card>
      </div>
      {id && (
        <Card
          className="self-start"
          title={detail ? materialById.get(detail.batch.material)!.name : id}
          right={
            detail && (
              <Button onClick={() => showIn3d(detail.batch)}>
                <Crosshair size={14} aria-hidden /> Locate
              </Button>
            )
          }
        >
          <BatchBody id={id} />
        </Card>
      )}
    </div>
  );
}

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
}

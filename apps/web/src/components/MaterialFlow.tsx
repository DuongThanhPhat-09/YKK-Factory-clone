import { PRODUCTS, type ProductId } from '@twin/shared';
import { SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { type FlowMode, useUi } from '../store/ui';
import { CATEGORY_LEGEND, FlowFilters } from './batch';
import { IconButton, Segments, Switch, Tip } from './ui';

const MODES: { id: FlowMode; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'route', label: 'Route' },
  { id: 'live', label: 'Live' },
];
const ITEMS: { id: ProductId | 'all'; label: string; color?: string }[] = [
  { id: 'all', label: 'All' },
  ...PRODUCTS.map((p) => ({ id: p.id, label: p.name.replace(' Zipper', ''), color: p.color })),
];

/** Controls of the material flow view. What it shows comes from the simulation. */
export function MaterialFlow() {
  const mode = useUi((s) => s.flowMode);
  const route = useUi((s) => s.route);
  const filter = useUi((s) => s.flowFilter);
  const { setFlowMode, setRoute, setFlowFilter, toggle } = useUi.getState();
  const [more, setMore] = useState(false);
  const product = mode === 'route' ? route : mode === 'live' ? filter.product : null;
  const pick = (id: ProductId | 'all') => {
    const p = id === 'all' ? null : id;
    if (mode === 'live') setFlowFilter({ product: p });
    else if (p) setRoute(p);
    else setFlowMode('overview');
  };
}

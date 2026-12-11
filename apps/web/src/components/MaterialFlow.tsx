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
  return (
    <section
      aria-label="Material flow"
      data-occluder
      className="glass pointer-events-auto flex flex-col gap-2 rounded-xl px-3 py-2"
    >
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2">
        <Switch label="Flow" on onChange={() => toggle('showFlow')} />
        <Segments label="Display" value={mode} options={MODES} onPick={setFlowMode} />
        <Segments label="Product" value={product ?? 'all'} options={ITEMS} onPick={pick} />
        <ul aria-label="Colours" className="flex items-center gap-1.5">
          {CATEGORY_LEGEND.map(([color, label]) => (
            <li key={label}>
              <Tip label={label}>
                <i
                  role="img"
                  aria-label={label}
                  className="block size-3 rounded-sm"
                  style={{ background: color }}
                />
              </Tip>
            </li>
          ))}
        </ul>
        {mode === 'live' && (
          <IconButton label="Filter" icon={SlidersHorizontal} on={more} onClick={() => setMore(!more)} />
        )}
      </div>
      {mode === 'live' && more && <FlowFilters />}
    </section>
  );
}

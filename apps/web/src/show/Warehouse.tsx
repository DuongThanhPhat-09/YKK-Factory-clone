import { type TruckLive, type WarehouseDef, warehouseById, WAREHOUSES } from '@twin/shared';
import { ArrowDownToLine, ArrowUpFromLine, Box, Truck } from 'lucide-react';
import { useState } from 'react';
import { RackMap } from '../components/RackMap';
import { Button, Card, Meter, Segments } from '../components/ui';
import { useT } from '../i18n';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';
import { Sheet } from './Sheet';

const PHASE: Record<TruckLive['phase'], string> = {
  ARRIVING: 'Truck arriving',
  DOCKED: 'Truck at the dock',
  HANDLING: 'Pallets on the tail lift',
  LEAVING: 'Truck leaving',
};

/** The road trucks at the dock of a store. The store of Factory 2 has none. */
function Dock({ id }: { id: string }) {
  const t = useT();
  const dock = id === 'WH1' ? 'RECV' : id === 'WH3' ? 'DOCK' : null;
  // As one string, so that the page is drawn again only when a phase changes.
  const trucks = useLive((s) =>
    (s.live?.flow.trucks ?? [])
      .filter((k) => k.dock === dock)
      .map((k) => `${k.id}|${k.phase}`)
      .join(),
  );
  if (!dock) return null;
  return (
    <Card title={t(dock === 'RECV' ? 'Receiving dock' : 'Shipping dock')}>
      <ul className="space-y-2 text-sm">
        {trucks
          .split(',')
          .filter(Boolean)
          .map((x) => {
            const [truck, phase] = x.split('|') as [string, TruckLive['phase']];
            return (
              <li key={truck} className="flex items-center gap-3">
                <Truck size={18} aria-hidden className="text-accent" /> {t(PHASE[phase])}
              </li>
            );
          })}
        {!trucks && <li className="text-ink-2">{t('No truck at the moment')}</li>}
      </ul>
    </Card>
  );
}

export default function Warehouse() {
  const t = useT();
  const [id, setId] = useState<WarehouseDef['id']>('WH1');
  const def = warehouseById.get(id)!;
  const w = useLive((s) => s.live?.warehouses.find((x) => x.id === id));
  const selectDepartment = useUi((s) => s.selectDepartment);
  if (!w) return <Sheet title={t('Warehouse')} />;
  const item = def.items.find((i) => i.id === w.crane.itemId);
  const storing = w.crane.direction === 'INBOUND';
  return (
    <Sheet
      title={t('Warehouse')}
      right={
        <>
          <Segments
            label={t('Warehouse')}
            value={id}
            options={WAREHOUSES.map((x) => ({ id: x.id, label: t(`Factory ${x.id.slice(-1)}`) }))}
            onPick={setId}
          />
          <Button onClick={() => selectDepartment(id)}>
            <Box size={14} aria-hidden /> {t('Show in 3D')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title={t(def.name)} className="xl:col-span-2">
          <div className="mb-4">
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-ink-2">
                {t('{n} of {total} places taken', { n: w.occupied, total: w.total })}
              </span>
              <b className="tnum">{Math.round((w.occupied / w.total) * 100)}%</b>
            </div>
            <Meter value={w.occupied / w.total} label={t('Places taken')} />
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <RackMap w={def} side={0} slots={w.slots} crane={w.crane} />
            <RackMap w={def} side={1} slots={w.slots} crane={w.crane} />
          </div>
          <ul aria-label={t('Goods')} className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-2">
            {def.items.map((i, k) => (
              <li key={i.id} className="flex items-center gap-1.5">
                <i className="size-2.5 rounded-sm" style={{ background: i.color }} />
                {t(i.name)}
                <span className="tnum text-ink-3">{w.slots.filter((x) => x === k).length}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-ink-3">
            {t('Fictional levels, chosen for a lively picture. They are not the stock of any real factory.')}
          </p>
        </Card>
        <div className="space-y-4">
          <Card title={t('Crane')}>
            <div className="flex items-center gap-3 text-sm">
              {w.crane.busy && item ? (
                <>
                  {storing ? (
                    <ArrowDownToLine size={18} className="text-accent" aria-hidden />
                  ) : (
                    <ArrowUpFromLine size={18} className="text-accent" aria-hidden />
                  )}
                  {t(storing ? 'Storing {what}' : 'Fetching {what}', { what: t(item.name).toLowerCase() })}
                </>
              ) : (
                <span className="text-ink-2">{t('Waiting')}</span>
              )}
            </div>
          </Card>
          <Dock id={id} />
        </div>
      </div>
    </Sheet>
  );
}

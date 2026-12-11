import { formatSimTime, type WarehouseDef, warehouseById, WAREHOUSES } from '@twin/shared';
import { ArrowDownToLine, ArrowUpFromLine, Box } from 'lucide-react';
import { useState } from 'react';
import { Card, Empty, Meter, num, Page, pct, Segments, Stat, StatusBadge, Button } from '../components/ui';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';

/** Front elevation of one rack side. Same slot indexing as the simulation. */
function RackMap({
  w,
  side,
  slots,
  crane,
}: {
  w: WarehouseDef;
  side: 0 | 1;
  slots: number[];
  crane: { busy: boolean; slot: number };
}) {
  return (
    <div>
      <div className="mb-1 text-[11px] text-ink-3">{side === 0 ? 'Left rack' : 'Right rack'}</div>
      <div className="grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${w.bays}, minmax(0, 1fr))` }}>
        {Array.from({ length: w.levels }, (_, k) => w.levels - 1 - k).flatMap((level) =>
          Array.from({ length: w.bays }, (_, bay) => {
            const i = level * w.bays * 2 + bay * 2 + side;
            const item = w.items[slots[i] ?? -1];
            const active = crane.busy && crane.slot === i;
            return (
              <div
                key={i}
                title={`Bay ${bay + 1}, level ${level + 1}: ${item ? item.name : 'empty'}`}
                className="aspect-square rounded-[3px] border"
                style={{
                  background: item?.color ?? 'transparent',
                  borderColor: active ? '#00d4ff' : item ? 'transparent' : '#2b3a55',
                  boxShadow: active ? '0 0 0 2px #00d4ff' : 'none',
                }}
              />
            );
          }),
        )}
      </div>
    </div>
  );
}

export default function Warehouse() {
  const [id, setId] = useState<string>('WH1');
  const w = useLive((s) => s.live?.warehouses.find((x) => x.id === id));
  const status = useLive((s) => (w ? s.live?.machines[w.machineId]?.status : undefined));
  const selectDepartment = useUi((s) => s.selectDepartment);
  const def = warehouseById.get(id)!;
  if (!w) return <Page title="Storage" />;
  const qty = w.items.reduce((n, i) => n + i.pallets, 0);
}

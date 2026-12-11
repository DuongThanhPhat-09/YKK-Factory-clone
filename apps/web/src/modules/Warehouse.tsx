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

  return (
    <Page
      title="Storage"
      right={
        <div className="flex gap-2">
          <Segments
            label="Warehouse"
            value={id}
            options={WAREHOUSES.map((x) => ({ id: x.id as string, label: x.name }))}
            onPick={setId}
          />
          <Button onClick={() => selectDepartment(id)}>
            <Box size={14} aria-hidden /> 3D
          </Button>
        </div>
      }
    >
      <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-5">
        <Stat label="Stored" value={`${w.occupied} / ${w.total}`} sub={pct(w.occupied / w.total, 0)} />
        <Stat label="Pallets" value={qty} />
        <Stat label="In today" value={w.inboundToday} />
        <Stat label="Out today" value={w.outboundToday} />
        <Stat label="Queue" value={w.queue} tone={w.queue >= 5 ? 'warn' : undefined} />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Racks" className="xl:col-span-2" right={status && <StatusBadge status={status} />}>
          <div className="grid gap-5 md:grid-cols-2">
            <RackMap w={def} side={0} slots={w.slots} crane={w.crane} />
            <RackMap w={def} side={1} slots={w.slots} crane={w.crane} />
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-2">
            {def.items.map((i) => (
              <span key={i.id} className="flex items-center gap-1.5">
                <i className="size-2.5 rounded-sm" style={{ background: i.color }} />
                {i.name}
              </span>
            ))}
          </div>
        </Card>
        <Card title="Crane">
          {w.crane.busy ? (
            <div className="mb-4 flex items-center gap-3 text-sm">
              {w.crane.direction === 'INBOUND' ? (
                <ArrowDownToLine className="text-accent" />
              ) : (
                <ArrowUpFromLine className="text-accent" />
              )}
              <div>
                <b>
                  {w.crane.direction === 'INBOUND' ? 'Storing' : 'Retrieving'}{' '}
                  {def.items.find((i) => i.id === w.crane.itemId)?.name.toLowerCase()}
                </b>
                <div className="text-xs text-ink-3">Location {w.crane.slot + 1}</div>
              </div>
            </div>
          ) : (
            <p className="mb-4 text-sm text-ink-2">Idle</p>
          )}
          <div className="text-xs font-semibold">Recent</div>
          <ul className="tnum mt-1 text-xs">
            {w.recent.slice(0, 9).map((m) => (
              <li key={m.id} className="flex items-center gap-2 border-b border-line/60 py-1 last:border-0">
                {m.direction === 'INBOUND' ? (
                  <ArrowDownToLine size={13} className="text-ink-3" />
                ) : (
                  <ArrowUpFromLine size={13} className="text-ink-3" />
                )}
                <span className="text-ink-2">{def.items.find((i) => i.id === m.itemId)?.name}</span>
                <span className="ml-auto">{num(m.quantity)}</span>
                <span className="w-16 text-right text-ink-3">{formatSimTime(m.simMinute)}</span>
              </li>
            ))}
          </ul>
          {w.recent.length === 0 && <Empty>None</Empty>}
        </Card>
        <Card title="Stock" className="xl:col-span-3">
          <div className="grid gap-x-8 gap-y-3 md:grid-cols-2">
            {def.items.map((item, i) => {
              const x = w.items[i]!;
              return (
                <div key={item.id}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-ink-2">{item.name}</span>
                    <span className="tnum">
                      {num(x.quantity)} {item.unit}{' '}
                      <span className="text-ink-3">
                        {x.pallets} / {item.maxPallets}
                        {x.inTransit > 0 && ` +${x.inTransit}`}
                      </span>
                    </span>
                  </div>
                  <Meter value={x.pallets / item.maxPallets} color={item.color} label={item.name} />
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </Page>
  );
}

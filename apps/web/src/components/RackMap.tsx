import { type WarehouseDef } from '@twin/shared';
import { useT } from '../i18n';

/** Front elevation of one rack side. Same slot indexing as the simulation. */
export function RackMap({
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
  const t = useT();
  return (
    <div>
      <div className="mb-1 text-[11px] text-ink-3">{t(side === 0 ? 'Left rack' : 'Right rack')}</div>
      <div className="grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${w.bays}, minmax(0, 1fr))` }}>
        {Array.from({ length: w.levels }, (_, k) => w.levels - 1 - k).flatMap((level) =>
          Array.from({ length: w.bays }, (_, bay) => {
            const i = level * w.bays * 2 + bay * 2 + side;
            const item = w.items[slots[i] ?? -1];
            const active = crane.busy && crane.slot === i;
            return (
              <div
                key={i}
                title={t('Bay {bay}, level {level}: {what}', {
                  bay: bay + 1,
                  level: level + 1,
                  what: t(item ? item.name : 'empty'),
                })}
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

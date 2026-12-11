import { type DependencyLive, departmentById, machineById } from '@twin/shared';
import { quantityOf } from '../components/batch';
import { Card, duration, Empty, Meter, num, Page } from '../components/ui';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';

const head = 'px-2 py-1.5 text-left font-medium';
const cell = 'px-2 py-1.5';

const order = (d: DependencyLive) => (d.shortageMin === null ? 1e6 + d.level / d.capacity : d.shortageMin);
const perMin = (v: number, unit: string) => `${num(v, v < 10 ? 2 : 0)} ${unit}/min`;

export default function Stock() {
  const list = useLive((s) => s.live?.flow.dependencies) ?? [];
  const selectMachine = useUi((s) => s.selectMachine);
  const rows = [...list].sort((a, b) => order(a) - order(b));
  return (
    <Page title="Stock" hint="Stocks at risk come first.">
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-ink-3">
              <tr>
                {['Stock', 'Level', 'Incoming', 'Used', 'Supplied', 'Lasts', 'Waiting', 'Feeds'].map((h) => (
                  <th key={h} className={head}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const short = d.shortageMin !== null && d.shortageMin <= 0;
                const soon = d.shortageMin !== null && d.shortageMin <= 15;
                return (
                  <tr key={d.buffer} className="border-t border-line/60 align-top">
                    <td className={cell}>{d.name}</td>
                    <td className={`${cell} tnum min-w-36`}>
                      <div className="mb-1">
                        {quantityOf(d.level, d.unit)} <span className="text-ink-3">of {num(d.capacity)}</span>
                      </div>
                      <Meter
                        value={d.level / d.capacity}
                        color={short ? '#ef4444' : soon ? '#f59e0b' : '#338ced'}
                        label={d.name}
                      />
                    </td>
                    <td className={`${cell} tnum`}>{quantityOf(d.inTransit, d.unit)}</td>
                    <td className={`${cell} tnum`}>{perMin(d.outRate, d.unit)}</td>
                    <td className={`${cell} tnum`}>{perMin(d.inRate, d.unit)}</td>
                    <td className={`${cell} tnum font-semibold`}>
                      {short ? (
                        <span className="text-red-400">Short</span>
                      ) : d.shortageMin === null ? (
                        <span className="font-normal text-ink-3">Stable</span>
                      ) : (
                        <span className={soon ? 'text-amber-400' : ''}>{duration(d.shortageMin)}</span>
                      )}
                    </td>
                    <td className={cell}>
                      {d.waiting.map((id) => (
                        <button
                          key={id}
                          onClick={() => selectMachine(id)}
                          className="mr-1 rounded bg-panel-2 px-1.5 py-0.5 hover:text-accent"
                        >
                          {machineById.get(id)!.id}
                        </button>
                      ))}
                    </td>
                    <td className={cell}>
                      {d.affected.map((x) => departmentById.get(x)!.short).join(' → ') || 'Customers'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <Empty>No data</Empty>}
      </Card>
    </Page>
  );
}

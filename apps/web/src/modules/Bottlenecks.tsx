import { type BalanceFlag, type BalanceLive, type BottleneckLive, machineById } from '@twin/shared';
import { Box } from 'lucide-react';
import { departmentName } from '../components/batch';
import { Button, Card, duration, Empty, Meter, num, Page, pct, Stat } from '../components/ui';
import { CAUSE } from '../scene/flow/where';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';

function Bottleneck({ b, rank }: { b: BottleneckLive; rank: number }) {
  const { selectMachine } = useUi();
  const show = () => {
    selectMachine(b.machineId);
    useUi.setState({ showBottlenecks: true });
  };
  const cause = CAUSE[b.cause];
  return (
    <Card
      title={`${rank}. ${b.stage}`}
      hint={`${departmentName(b.departmentId)}, ${machineById.get(b.machineId)!.name}. Affects ${b.downstream.map(departmentName).join(', ') || 'nothing else'}.`}
      right={
        <Button onClick={show}>
          <Box size={14} aria-hidden /> 3D
        </Button>
      }
    >
      <p className="mb-3 flex items-center gap-2 text-sm">
        <i className="size-2.5 rounded-full" style={{ background: cause.color }} />
        <b>{cause.label}</b> {/* The cause is already named. */}
        <span className="truncate text-ink-2">
          {b.evidence.replace(/^(Waiting for material|Blocked): /, '')}
        </span>
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Queue" value={`${b.queue} / ${b.queueCapacity}`} />
        <Stat label="Utilization" value={pct(b.utilization, 0)} />
        <Stat
          label="Throughput"
          value={num(b.throughput, b.throughput < 10 ? 1 : 0)}
          sub={`/ ${num(b.capacity, b.capacity < 10 ? 1 : 0)} ${b.unit}/min`}
        />
        <Stat label="Waiting" value={duration(b.waitMin)} />
      </div>
    </Card>
  );
}

const FLAG: Record<BalanceFlag, { label: string; color: string }> = {
  BOTTLENECK: { label: 'Bottleneck', color: '#ef4444' },
  UNDER_CAPACITY: { label: 'Under capacity', color: '#f59e0b' },
  STARVED: { label: 'Starved', color: '#f59e0b' },
  BLOCKED: { label: 'Blocked', color: '#f59e0b' },
  EXCESS_WIP: { label: 'Excess WIP', color: '#f59e0b' },
  SHORTAGE: { label: 'Shortage', color: '#ef4444' },
};

const figure = (v: number) => num(v, v > 0 && v < 10 ? 1 : 0);

function Flags({ b }: { b: BalanceLive }) {
  if (b.flags.length === 0)
    return (
      <span className="inline-flex items-center gap-1.5 text-ink-2">
        <i className="size-2 rounded-full bg-emerald-500" />
        Balanced
      </span>
    );
  return (
    <span className="inline-flex flex-wrap justify-end gap-x-2 gap-y-0.5">
      {b.flags.map((f) => (
        <span key={f} className="inline-flex items-center gap-1.5">
          <i className="size-2 rounded-full" style={{ background: FLAG[f].color }} />
          {FLAG[f].label}
        </span>
      ))}
    </span>
  );
}

/** Supply against demand per department, from the simulation's own counters. */
function Balance({ list }: { list: BalanceLive[] }) {
  return (
    <Card
      title="Production balance"
      hint="Per department over the last hour: what it made, what its working machines could make, and what the departments after it could use at their capacity. Inventory is its output still waiting to be used. All figures are simulated."
    >
      <div className="overflow-x-auto">
        <table className="tnum w-full min-w-[760px] text-right text-xs">
          <thead className="text-ink-3">
            <tr>
              {[
                'Department',
                'Output',
                'Capacity',
                'Can be used',
                'Inventory',
                'Buffer',
                'Waiting',
                'Runs out',
                'State',
              ].map((h) => (
                <th key={h} className="py-1.5 pl-3 font-medium first:pl-0 first:text-left">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((b) => (
              <tr key={b.departmentId} className="border-t border-line/60 align-top">
                <td className="max-w-72 py-1.5 text-left">
                  <div className="font-medium text-ink">{departmentName(b.departmentId)}</div>
                  <div className="truncate text-[11px] text-ink-3" title={b.note}>
                    {b.note}
                  </div>
                </td>
                <td className="py-1.5 pl-3">
                  {figure(b.outputRate)} <span className="text-ink-3">{b.unit}/min</span>
                </td>
                <td className="py-1.5 pl-3">{figure(b.capacity)}</td>
                <td className="py-1.5 pl-3">{b.demand === null ? '–' : figure(b.demand)}</td>
                <td className="py-1.5 pl-3">
                  {num(b.inventory)}{' '}
                  <span className="text-ink-3">{b.unit === 'mov' ? 'pallets' : b.unit}</span>
                </td>
                <td className="w-20 py-1.5 pl-3">
                  <div className="mb-1">{pct(b.bufferUse, 0)}</div>
                  <Meter value={b.bufferUse} label={`${departmentName(b.departmentId)} buffer use`} />
                </td>
                <td className="py-1.5 pl-3">
                  {b.starved + b.blocked > 0 ? (
                    <>
                      {b.starved + b.blocked}/{b.machines}{' '}
                      <span className="text-ink-3">{duration(b.waitingMin)}</span>
                    </>
                  ) : (
                    <span className="text-ink-3">None</span>
                  )}
                </td>
                <td className="py-1.5 pl-3">
                  {b.shortageMin === null ? <span className="text-ink-3">–</span> : duration(b.shortageMin)}
                </td>
                <td className="py-1.5 pl-3">
                  <Flags b={b} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export default function Bottlenecks() {
  const list = useLive((s) => s.live?.flow.bottlenecks) ?? [];
  const balance = useLive((s) => s.live?.flow.balance) ?? [];
  return (
    <Page title="Bottlenecks">
      <div className="grid gap-4">
        {list.length === 0 ? (
          <Card>
            <Empty>No bottleneck now</Empty>
          </Card>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {list.map((b, i) => (
              <Bottleneck key={b.stageId} b={b} rank={i + 1} />
            ))}
          </div>
        )}
        {balance.length > 0 && <Balance list={balance} />}
      </div>
    </Page>
  );
}

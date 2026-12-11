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

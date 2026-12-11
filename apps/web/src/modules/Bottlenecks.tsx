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
}

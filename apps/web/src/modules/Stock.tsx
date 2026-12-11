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
}

import { departmentById, type Insight, machineById } from '@twin/shared';
import { CircleCheck, Crosshair } from 'lucide-react';
import { useResource } from '../api';
import { Button, Hint, Page, SEVERITY_COLOR, SeverityBadge } from '../components/ui';
import { useUi } from '../store/ui';

export default function Insights() {
  const { data, error } = useResource<Insight[]>('/insights', 3000);
  const selectMachine = useUi((s) => s.selectMachine);
}

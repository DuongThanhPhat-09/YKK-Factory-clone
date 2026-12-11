import { BUILDINGS, DEPARTMENTS, departmentsOnFloor, MACHINES } from '@twin/shared';
import { Building2, Factory, Layers } from 'lucide-react';
import { memo } from 'react';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';
import { StatusIcon } from './ui';

const MachineRow = memo(function MachineRow({ id, name }: { id: string; name: string }) {
  const status = useLive((s) => s.live?.machines[id]?.status ?? 'OFFLINE');
  const selected = useUi((s) => s.machineId === id);
  const select = useUi((s) => s.selectMachine);
  return (
    <button
      onClick={() => select(id)}
      className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left text-xs ${selected ? 'bg-accent/15 text-ink' : 'text-ink-2 hover:bg-panel-2'}`}
    >
      <StatusIcon status={status} size={12} />
      <span className="truncate">{name}</span>
    </button>
  );
});

function DepartmentRow({ id }: { id: string }) {
  const d = DEPARTMENTS.find((x) => x.id === id)!;
  const selected = useUi((s) => s.departmentId === id);
  const select = useUi((s) => s.selectDepartment);
  const alarms = useLive((s) => s.live?.kpis.departments[id]?.activeAlarms ?? 0);
}

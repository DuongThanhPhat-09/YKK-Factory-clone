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
  return (
    <li>
      <button
        onClick={() => select(id)}
        aria-expanded={selected}
        className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs font-medium ${selected ? 'bg-panel-2 text-ink' : 'text-ink-2 hover:bg-panel-2'}`}
      >
        <i className="h-3 w-1 shrink-0 rounded-full" style={{ background: d.color }} />
        <span className="truncate">{d.name}</span>
        {alarms > 0 && (
          <span className="tnum ml-auto rounded bg-crit/20 px-1 text-[10px] text-red-300">{alarms}</span>
        )}
      </button>
      {selected && (
        <div className="my-1 ml-3 border-l border-line pl-1">
          {MACHINES.filter((m) => m.departmentId === id).map((m) => (
            <MachineRow key={m.id} id={m.id} name={m.name} />
          ))}
        </div>
      )}
    </li>
  );
}

export function Explorer() {
  const building = useUi((s) => s.building);
  const floorId = useUi((s) => s.floorId);
  const selectBuilding = useUi((s) => s.selectBuilding);
  const enter = useUi((s) => s.enter);
  const overview = useUi((s) => s.overview);

  return (
    <nav
      aria-label="Factory explorer"
      data-occluder
      className="glass pointer-events-auto flex max-h-full w-60 flex-col rounded-xl"
    >
      <div className="overflow-y-auto p-2">
        <button
          onClick={overview}
          className={`mb-1 flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs font-semibold ${building ? 'text-ink-2 hover:bg-panel-2' : 'bg-panel-2 text-ink'}`}
        >
          <Factory size={14} aria-hidden className="text-accent" /> Whole site
        </button>
        <ul className="ml-2 space-y-1 border-l border-line pl-1">
          {BUILDINGS.map((b) => (
            <li key={b.id}>
              <button
                onClick={() => selectBuilding(b.id)}
                aria-expanded={building === b.id}
                className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs font-semibold ${building === b.id ? 'text-ink' : 'text-ink-2 hover:bg-panel-2'}`}
              >
                <Building2 size={14} className={building === b.id ? 'text-accent' : ''} />
                {b.name}
              </button>
              {building === b.id && (
                <div className="ml-3 space-y-1 border-l border-line pl-1">
                  {b.floors.map((f) => (
                    <div key={f.id}>
                      {b.floors.length > 1 && (
                        <button
                          onClick={() => enter(b.id, f.id)}
                          className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left text-[11px] ${floorId === f.id ? 'text-accent' : 'text-ink-3 hover:text-ink'}`}
                        >
                          <Layers size={12} /> {f.name}
                        </button>
                      )}
                      <ul className={b.floors.length > 1 ? 'ml-2' : ''}>
                        {departmentsOnFloor(f.id).map((d) => (
                          <DepartmentRow key={d.id} id={d.id} />
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}

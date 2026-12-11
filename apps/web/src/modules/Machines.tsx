import { DEPARTMENTS, MACHINE_STATUSES, MACHINES, type MachineDef, type MachineStatus } from '@twin/shared';
import { useState } from 'react';
import { Empty, num, Page, pct, Segments, STATUS, StatusIcon } from '../components/ui';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';

function Tile({ m }: { m: MachineDef }) {
  const status = useLive((s) => s.live?.machines[m.id]?.status ?? 'OFFLINE');
  const oee = useLive((s) => pct(s.live?.machines[m.id]?.oee ?? 0, 0));
  const rate = useLive((s) => s.live?.machines[m.id]?.rate ?? 0);
  const select = useUi((s) => s.selectMachine);
  return (
    <button
      onClick={() => select(m.id)}
      title={m.name}
      aria-label={`${m.id}, ${STATUS[status].label}, OEE ${oee}`}
      className="flex items-center gap-2 rounded-lg border border-line bg-panel-2/60 px-2.5 py-2 text-left transition-colors hover:border-accent"
    >
      <StatusIcon status={status} size={16} />
      <span className="min-w-0 flex-1 truncate font-mono text-xs">{m.id}</span>
      <span className="text-right leading-tight">
        <span className="tnum block text-xs font-semibold">{oee}</span>
        <span className="tnum block text-[10px] text-ink-3">
          {num(rate, rate < 10 ? 1 : 0)} {m.unit}
        </span>
      </span>
    </button>
  );
}

/** Every machine at a glance. */
export default function Machines() {
  const [only, setOnly] = useState<MachineStatus | 'ALL'>('ALL');
  const states = useLive((s) => MACHINES.map((m) => s.live?.machines[m.id]?.status ?? 'OFFLINE').join());
  const status = new Map(states.split(',').map((x, i) => [MACHINES[i]!.id, x as MachineStatus]));
  const count = (s: MachineStatus) => [...status.values()].filter((x) => x === s).length;
  const groups = DEPARTMENTS.map((d) => ({
    d,
    list: MACHINES.filter((m) => m.departmentId === d.id && (only === 'ALL' || status.get(m.id) === only)),
  })).filter((g) => g.list.length > 0);
  return (
    <Page
      title="Machines"
      right={
        <Segments<MachineStatus | 'ALL'>
          label="Status"
          value={only}
          options={[
            { id: 'ALL', label: 'All', badge: MACHINES.length },
            ...MACHINE_STATUSES.map((s) => ({
              id: s,
              label: STATUS[s].label,
              icon: STATUS[s].icon,
              badge: count(s),
            })),
          ]}
          onPick={setOnly}
        />
      }
    >
      <div className="grid gap-4 lg:grid-cols-2">
        {groups.map(({ d, list }) => (
          <section key={d.id} aria-label={d.name}>
            <h3 className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-ink-2">
              <i className="h-3 w-1 rounded-full" style={{ background: d.color }} /> {d.name}
            </h3>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-2">
              {list.map((m) => (
                <Tile key={m.id} m={m} />
              ))}
            </div>
          </section>
        ))}
      </div>
      {groups.length === 0 && <Empty>None</Empty>}
    </Page>
  );
}

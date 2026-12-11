import { departmentById, type Insight, machineById } from '@twin/shared';
import { CircleCheck, Crosshair } from 'lucide-react';
import { useResource } from '../api';
import { Button, Hint, Page, SEVERITY_COLOR, SeverityBadge } from '../components/ui';
import { useUi } from '../store/ui';

export default function Insights() {
  const { data, error } = useResource<Insight[]>('/insights', 3000);
  const selectMachine = useUi((s) => s.selectMachine);
  return (
    <Page title="Insights" hint="Found by local rules. No AI service is used.">
      {error && <p className="mb-4 text-sm text-amber-300">{error}</p>}
      {data?.length === 0 && (
        <div className="rounded-xl border border-line bg-panel py-14 text-center">
          <CircleCheck className="mx-auto mb-2 text-emerald-400" />
          <p className="text-sm">All good</p>
        </div>
      )}
      <ul className="grid gap-3 xl:grid-cols-2">
        {data?.map((i) => (
          <li
            key={i.id}
            className="rounded-xl border border-line bg-panel p-4"
            style={{ borderLeft: `3px solid ${SEVERITY_COLOR[i.severity]}` }}
          >
            <div className="mb-2 flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                  {i.title} <Hint>{`${i.possibleCause} ${i.suggestion}`}</Hint>
                </h3>
                <p className="text-xs text-ink-3">
                  {i.departmentId ? departmentById.get(i.departmentId)?.name : 'Factory'}
                </p>
              </div>
              <SeverityBadge severity={i.severity} />
            </div>
            <ul className="tnum mb-2.5 flex flex-wrap gap-1.5 text-xs text-ink-2">
              {i.evidence.map((e) => (
                <li key={e} className="rounded-md bg-panel-2 px-2 py-1">
                  {e}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-1.5">
              {i.machineIds.map((id) => (
                <Button key={id} className="!px-2 !py-0.5" onClick={() => selectMachine(id)}>
                  <Crosshair size={11} aria-hidden /> {machineById.get(id)?.name ?? id}
                </Button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </Page>
  );
}

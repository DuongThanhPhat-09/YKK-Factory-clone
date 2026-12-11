import {
  type AlarmDto,
  buildingById,
  departmentById,
  formatSimTime,
  machineById,
  type Severity,
} from '@twin/shared';
import { Check, Crosshair } from 'lucide-react';
import { useState } from 'react';
import { api, command, useResource } from '../api';
import { Button, Card, duration, Empty, Page, Segments, SeverityBadge } from '../components/ui';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';

type Filter = 'OPEN' | 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'OPEN', label: 'Open' },
  { id: 'ACTIVE', label: 'Active' },
  { id: 'ACKNOWLEDGED', label: 'Acknowledged' },
  { id: 'RESOLVED', label: 'Resolved' },
];
const SEVERITY_ORDER: Record<Severity, number> = { CRITICAL: 0, WARNING: 1, INFO: 2 };

export default function Alarms() {
  const [filter, setFilter] = useState<Filter>('OPEN');
  const [severity, setSeverity] = useState<Severity | 'ALL'>('ALL');
  const open = useLive((s) => s.live?.alarms ?? []);
  const now = useLive((s) => s.live?.t ?? 0);
  const { data: resolved } = useResource<AlarmDto[]>(
    filter === 'RESOLVED' ? '/alarms?status=RESOLVED&limit=150' : null,
    4000,
  );
  const selectMachine = useUi((s) => s.selectMachine);
  const selectDepartment = useUi((s) => s.selectDepartment);

  const list = (
    filter === 'RESOLVED' ? (resolved ?? []) : open.filter((a) => filter === 'OPEN' || a.status === filter)
  )
    .filter((a) => severity === 'ALL' || a.severity === severity)
    .sort((a, b) =>
      filter === 'RESOLVED'
        ? b.simMinute - a.simMinute
        : SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.simMinute - a.simMinute,
    );
  const n = (f: (a: AlarmDto) => boolean) => open.filter(f).length;

  return (
    <Page title="Alarms" hint="Acknowledging an alarm does not repair the machine.">
      <Card
        title={
          <span className="flex gap-3 text-xs font-normal">
            {(['CRITICAL', 'WARNING'] as const).map((x) => (
              <span key={x} className="flex items-center gap-1.5">
                <SeverityBadge severity={x} />
                <b className="tnum">{n((a) => a.severity === x)}</b>
              </span>
            ))}
          </span>
        }
        right={
          <div className="flex gap-2">
            <select
              aria-label="Severity"
              className="field text-xs"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as typeof severity)}
            >
              <option value="ALL">All</option>
              <option value="CRITICAL">Critical</option>
              <option value="WARNING">Warning</option>
            </select>
            <Segments label="Status" value={filter} options={FILTERS} onPick={setFilter} />
          </div>
        }
      >
        {list.length === 0 ? (
          <Empty>No alarms</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-ink-3">
                <tr>
                  {['Severity', 'Alarm', 'Machine', 'Location', 'Raised', 'For', 'Status', ''].map((h, i) => (
                    <th key={i} className="py-2 pr-3 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map((a) => {
                  const m = a.machineId ? machineById.get(a.machineId) : null;
                  return (
                    <tr key={a.id} className="border-t border-line/60 hover:bg-panel-2/50">
                      <td className="py-2 pr-3">
                        <SeverityBadge severity={a.severity} />
                      </td>
                      <td className="max-w-sm pr-3">
                        <div>{a.description}</div>
                        <div className="font-mono text-[10px] text-ink-3">{a.code}</div>
                      </td>
                      <td className="pr-3">{m?.name ?? 'Department'}</td>
                      <td className="pr-3 text-ink-2">
                        {buildingById.get(a.buildingId as 'F1')?.name},{' '}
                        {departmentById.get(a.departmentId)?.name}
                      </td>
                      <td className="tnum pr-3">{formatSimTime(a.simMinute)}</td>
                      <td className="tnum pr-3">
                        {duration(Math.max(0, (a.resolvedAt ?? now) - a.simMinute))}
                      </td>
                      <td className="pr-3 text-ink-2">{a.status[0] + a.status.slice(1).toLowerCase()}</td>
                      <td>
                        <div className="flex justify-end gap-1.5">
                          {a.status === 'ACTIVE' && (
                            <Button
                              onClick={() =>
                                void command(() => api(`/alarms/${a.id}/acknowledge`, { method: 'POST' }))
                              }
                            >
                              <Check size={13} aria-hidden /> Acknowledge
                            </Button>
                          )}
                          <Button
                            onClick={() =>
                              a.machineId ? selectMachine(a.machineId) : selectDepartment(a.departmentId)
                            }
                          >
                            <Crosshair size={13} aria-hidden /> Locate
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </Page>
  );
}

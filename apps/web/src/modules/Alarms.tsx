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
}

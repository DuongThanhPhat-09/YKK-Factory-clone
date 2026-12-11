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
}

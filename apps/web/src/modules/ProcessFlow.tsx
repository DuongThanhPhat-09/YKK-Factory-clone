import {
  bufferById,
  MACHINES,
  type MachineStatus,
  PROCESS_NODES,
  processNodeById,
  type ProductId,
  type ProductRouteDto,
  STATUS_COLORS,
} from '@twin/shared';
import { ArrowDown, ArrowUp, Box, Pencil, RotateCcw, Save, X } from 'lucide-react';
import { useState } from 'react';
import { api, command, useResource } from '../api';
import { Button, Card, num, Page, Segments, STATUS } from '../components/ui';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';

const W = 138;
const H = 64;
const GAP_X = 34;
const GAP_Y = 44;

/** Worst status first: one bad machine should colour the node. */
const RANK: MachineStatus[] = ['FAULT', 'WARNING', 'IDLE', 'MAINTENANCE', 'OFFLINE', 'RUNNING'];

function nodeState(id: string): (s: ReturnType<typeof useLive.getState>) => string {
  return (s) => {
    const n = processNodeById.get(id)!;
    const live = s.live;
    if (!live) return 'OFFLINE|';
    if (n.stageId) {
      const ms = MACHINES.filter((m) => m.stageId === n.stageId);
      const states = ms.map((m) => live.machines[m.id]!.status);
      const worst = RANK.find((r) => states.includes(r))!;
      const total = ms.reduce((q, m) => q + live.machines[m.id]!.rate, 0);
      const running = states.filter((x) => x === 'RUNNING' || x === 'WARNING').length;
      return `${worst}|${num(total, total < 10 ? 1 : 0)} ${ms[0]!.unit}/min|${running}/${ms.length} running`;
    }
    if (n.bufferId) {
      const b = bufferById.get(n.bufferId)!;
      const v = live.buffers[n.bufferId]!;
      const low = v / b.capacity < 0.08;
      return `${low ? 'WARNING' : 'RUNNING'}|${num(v)} ${b.unit}|${num((v / b.capacity) * 100)}% full`;
    }
    const w = live.warehouses.find((x) => x.id === 'WH3')!;
    if (id === 'shipping') return `RUNNING|${num(live.demand.shippedToday)} pcs|shipped`;
    return `${live.machines[w.machineId]!.status}|${w.occupied}/${w.total}|stored`;
  };
}

function Node({
  id,
  x,
  y,
  active,
  color,
}: {
  id: string;
  x: number;
  y: number;
  active: boolean;
  color: string;
}) {
  const [status, l1, l2] = useLive(nodeState(id)).split('|') as [MachineStatus, string, string];
  const n = processNodeById.get(id)!;
  const select = useUi((s) => s.selectDepartment);
}

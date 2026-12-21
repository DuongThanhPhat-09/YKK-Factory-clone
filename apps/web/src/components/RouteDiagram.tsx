import {
  bufferById,
  type LiveState,
  MACHINES,
  type MachineStatus,
  type ProcessNode,
  processNodeById,
  type ProductRouteDto,
  STATUS_COLORS,
} from '@twin/shared';
import type { CSSProperties } from 'react';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';
import { num, STATUS } from './ui';

const W = 138;
const H = 64;
const GAP_X = 34;
const GAP_Y = 44;

/** Worst status first: one bad machine should colour the node. */
const RANK: MachineStatus[] = ['FAULT', 'WARNING', 'PAUSED', 'IDLE', 'MAINTENANCE', 'OFFLINE', 'RUNNING'];

/** Like `nodeState`, for the visual simulation: how full and how busy, without production figures. */
function shown(n: ProcessNode, live: LiveState): string {
  if (n.stageId) {
    const ms = MACHINES.filter((m) => m.stageId === n.stageId);
    const busy = ms.filter((m) => live.flow.machines[m.id]?.job).length;
    return `${busy ? 'RUNNING' : 'IDLE'}|${busy} of ${ms.length} working|`;
  }
  if (n.bufferId) {
    const full = live.buffers[n.bufferId]! / bufferById.get(n.bufferId)!.capacity;
    return `RUNNING|${num(full * 100)}% full|`;
  }
  if (n.id === 'shipping')
    return `RUNNING|${live.flow.trucks?.filter((k) => k.dock === 'DOCK').length ?? 0} trucks|`;
  const w = live.warehouses.find((x) => x.id === 'WH3')!;
  return `RUNNING|${num((w.occupied / w.total) * 100)}% full|`;
}

function nodeState(id: string): (s: ReturnType<typeof useLive.getState>) => string {
  return (s) => {
    const n = processNodeById.get(id)!;
    const live = s.live;
    if (!live) return 'OFFLINE|';
    // Without a server it is a picture of the work, not a report on it.
    if (s.source === 'browser') return shown(n, live);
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
    if (id === 'shipping') return `RUNNING|${num(live.demand.shippedToday)} pcs|shipped today`;
    return `${live.machines[w.machineId]!.status}|${w.occupied}/${w.total}|stored`;
  };
}

function Node({
  id,
  x,
  y,
  active,
  color,
  onOpen,
}: {
  id: string;
  x: number;
  y: number;
  active: boolean;
  color: string;
  onOpen?: ((n: ProcessNode) => void) | undefined;
}) {
  const [status, l1, l2] = useLive(nodeState(id)).split('|') as [MachineStatus, string, string];
  const n = processNodeById.get(id)!;
  const select = useUi((s) => s.selectDepartment);
  const open = () => (onOpen ? onOpen(n) : select(n.departmentId));
  return (
    <g
      transform={`translate(${x},${y})`}
      opacity={active ? 1 : 0.35}
      role="button"
      tabIndex={0}
      aria-label={`${n.label}: ${STATUS[status].label}. Open in 3D`}
      className="outline-none [&:focus-visible>rect]:stroke-[#00d4ff]"
      onClick={open}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && open()}
    >
      <title>{`${n.label}: ${STATUS[status].label}`}</title>
      <rect
        width={W}
        height={H}
        rx={8}
        fill="#141f33"
        stroke={active ? color : '#2b3a55'}
        strokeWidth={1.5}
      />
      <rect width={4} height={H - 16} y={8} x={6} rx={2} fill={STATUS_COLORS[status]} />
      <text x={18} y={21} fill="#e6edf7" fontSize={12.5} fontWeight={600}>
        {n.label}
      </text>
      <text x={18} y={38} fill="#9fb0c8" fontSize={11}>
        {l1}
      </text>
      <text x={18} y={53} fill="#7486a2" fontSize={10.5}>
        {status === 'RUNNING' ? l2 : STATUS[status].label}
      </text>
    </g>
  );
}

/** `phase` is how far along its dashes a line begins, for one that runs into another. */
function FlowPath({
  d,
  color,
  active,
  arrow = true,
  phase = 0,
}: {
  d: string;
  color: string;
  active: boolean;
  arrow?: boolean;
  phase?: number;
}) {
  return (
    <>
      <path d={d} fill="none" stroke="#2b3a55" strokeWidth={3} />
      {active && (
        <path
          d={d}
          fill="none"
          stroke={color}
          strokeWidth={2.5}
          className="flow-line"
          style={{ '--dash-from': `${phase}px` } as CSSProperties}
          markerEnd={arrow ? 'url(#arrow)' : undefined}
        />
      )}
    </>
  );
}

/** The route of a product. A step opens in the 3D view, or wherever `onOpen` leads. */
export function RouteDiagram({
  route,
  onOpen,
}: {
  route: ProductRouteDto;
  onOpen?: (n: ProcessNode) => void;
}) {
  const running = useLive((s) => s.live?.running ?? false);
  const longest = Math.max(...route.streams.map((s) => s.steps.length));
  const xOf = (i: number) => 92 + i * (W + GAP_X);
  const yOf = (r: number) => 24 + r * (H + GAP_Y);
  const tailY = yOf(route.streams.length) + 34;
  const endOf = (r: number) => xOf(route.streams[r]!.steps.length - 1) + W;
  const mergeX = xOf(longest - 1) + W + 34;
  const width = Math.max(mergeX + 60, xOf(route.tail.length - 1) + W + 40);
  const height = tailY + H + 24;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full"
      style={{ maxHeight: '62vh' }}
      role="img"
      aria-label={`${route.name} conceptual process route`}
    >
      <defs>
        <marker
          id="arrow"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto"
        >
          <path d="M0 0L10 5L0 10z" fill={route.color} />
        </marker>
      </defs>
      {route.streams.map((s, r) => {
        const y = yOf(r) + H / 2;
        const endX = endOf(r);
        return (
          <g key={s.name}>
            <text x={80} y={y + 4} textAnchor="end" fill="#9fb0c8" fontSize={12} fontWeight={600}>
              {s.name}
            </text>
            {s.steps.slice(1).map((_, i) => (
              <FlowPath
                key={i}
                d={`M${xOf(i) + W} ${y}H${xOf(i + 1) - 2}`}
                color={route.color}
                active={running}
              />
            ))}
            {/* The first goes all the way to the assembly. The others run into it, in step with its dashes. */}
            <FlowPath
              d={
                r === 0
                  ? `M${endX} ${y}H${mergeX}V${tailY - 24}H${xOf(0) + W / 2}V${tailY - 2}`
                  : `M${endX} ${y}H${mergeX - 1.5}`
              }
              color={route.color}
              active={running}
              arrow={r === 0}
              phase={r === 0 ? 0 : endX - endOf(0) + (y - yOf(0) - H / 2)}
            />
            {s.steps.map((id, i) => (
              <Node key={id} id={id} x={xOf(i)} y={yOf(r)} active color={route.color} onOpen={onOpen} />
            ))}
          </g>
        );
      })}
      <FlowPath
        d={`M${mergeX} ${tailY - 24}H${xOf(0) + W / 2}V${tailY - 2}`}
        color={route.color}
        active={running}
      />
      <text x={xOf(0) + W + 16} y={tailY - 32} fill="#7486a2" fontSize={11}>
        Assembly
      </text>
      {route.tail.slice(1).map((_, i) => (
        <FlowPath
          key={i}
          d={`M${xOf(i) + W} ${tailY + H / 2}H${xOf(i + 1) - 2}`}
          color={route.color}
          active={running}
        />
      ))}
      {route.tail.map((id, i) => (
        <Node key={id} id={id} x={xOf(i)} y={tailY} active color={route.color} onOpen={onOpen} />
      ))}
    </svg>
  );
}

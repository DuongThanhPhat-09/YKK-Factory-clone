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
  return (
    <g
      transform={`translate(${x},${y})`}
      opacity={active ? 1 : 0.35}
      role="button"
      tabIndex={0}
      aria-label={`${n.label}: ${STATUS[status].label}. Open in 3D`}
      className="outline-none [&:focus-visible>rect]:stroke-[#00d4ff]"
      onClick={() => select(n.departmentId)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && select(n.departmentId)}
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

function FlowPath({ d, color, active }: { d: string; color: string; active: boolean }) {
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
          markerEnd="url(#arrow)"
        />
      )}
    </>
  );
}

function Diagram({ route }: { route: ProductRouteDto }) {
  const running = useLive((s) => s.live?.running ?? false);
  const longest = Math.max(...route.streams.map((s) => s.steps.length));
  const xOf = (i: number) => 92 + i * (W + GAP_X);
  const yOf = (r: number) => 24 + r * (H + GAP_Y);
  const tailY = yOf(route.streams.length) + 34;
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
        const endX = xOf(s.steps.length - 1) + W;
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
            <path d={`M${endX} ${y}H${mergeX}V${tailY - 24}`} fill="none" stroke="#2b3a55" strokeWidth={3} />
            {running && (
              <path
                d={`M${endX} ${y}H${mergeX}V${tailY - 24}`}
                fill="none"
                stroke={route.color}
                strokeWidth={2.5}
                className="flow-line"
              />
            )}
            {s.steps.map((id, i) => (
              <Node key={id} id={id} x={xOf(i)} y={yOf(r)} active color={route.color} />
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
        <Node key={id} id={id} x={xOf(i)} y={tailY} active color={route.color} />
      ))}
    </svg>
  );
}

interface Draft {
  streams: { name: string; steps: string[] }[];
  tail: string[];
}

function StepList({
  title,
  steps,
  unused,
  onChange,
}: {
  title: string;
  steps: string[];
  unused: string[];
  onChange: (s: string[]) => void;
}) {
  const swap = (i: number, j: number) => {
    const next = [...steps];
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
  };
  return (
    <div className="rounded-lg border border-line p-2">
      <div className="mb-1 text-xs font-semibold">{title}</div>
      <ol className="space-y-1">
        {steps.map((s, i) => (
          <li key={s} className="flex items-center gap-1 rounded bg-panel-2 px-2 py-1 text-xs">
            <span className="flex-1">{processNodeById.get(s)!.label}</span>
            <button
              aria-label="Move earlier"
              disabled={i === 0}
              onClick={() => swap(i, i - 1)}
              className="p-0.5 text-ink-3 hover:text-ink disabled:opacity-30"
            >
              <ArrowUp size={13} />
            </button>
            <button
              aria-label="Move later"
              disabled={i === steps.length - 1}
              onClick={() => swap(i, i + 1)}
              className="p-0.5 text-ink-3 hover:text-ink disabled:opacity-30"
            >
              <ArrowDown size={13} />
            </button>
            <button
              aria-label="Remove step"
              disabled={steps.length === 1}
              onClick={() => onChange(steps.filter((x) => x !== s))}
              className="p-0.5 text-ink-3 hover:text-red-400 disabled:opacity-30"
            >
              <X size={13} />
            </button>
          </li>
        ))}
      </ol>
      <select
        aria-label={`Add a step to ${title}`}
        className="field mt-1 w-full text-xs"
        value=""
        onChange={(e) => e.target.value && onChange([...steps, e.target.value])}
      >
        <option value="">Add step…</option>
        {unused.map((id) => (
          <option key={id} value={id}>
            {processNodeById.get(id)!.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export default function ProcessFlow() {
  const { data, reload } = useResource<ProductRouteDto[]>('/routes');
  const [id, setId] = useState<ProductId>('coil');
  const [draft, setDraft] = useState<Draft | null>(null);
  const setRoute = useUi((s) => s.setRoute);
  const overview = useUi((s) => s.overview);
  const route = data?.find((r) => r.id === id);
  const shown: ProductRouteDto | undefined = route && draft ? { ...route, ...draft } : route;
  const used = new Set(draft ? [...draft.streams.flatMap((s) => s.steps), ...draft.tail] : []);
  const unused = PROCESS_NODES.map((n) => n.id).filter((x) => !used.has(x));

  const save = async () => {
    if (draft && (await command(() => api(`/routes/${id}`, { method: 'PUT', body: draft }), 'Route saved'))) {
      setDraft(null);
      await reload();
    }
  };
  const reset = async () => {
    if (await command(() => api(`/routes/${id}`, { method: 'DELETE' }), 'Route reset to default')) {
      setDraft(null);
      await reload();
    }
  };

  return (
    <Page
      title="Flow"
      right={
        <div className="flex flex-wrap gap-2">
          <Segments
            label="Product"
            value={id}
            options={(data ?? []).map((r) => ({
              id: r.id as ProductId,
              label: r.name.replace(' Zipper', '') + (r.isCustom ? ' *' : ''),
              color: r.color,
            }))}
            onPick={(x) => {
              setId(x);
              setDraft(null);
            }}
          />
          <Button
            onClick={() => {
              setRoute(id);
              overview();
            }}
          >
            <Box size={14} aria-hidden /> 3D
          </Button>
          {draft ? (
            <>
              <Button variant="primary" onClick={() => void save()}>
                <Save size={14} aria-hidden /> Save
              </Button>
              <Button onClick={() => setDraft(null)}>Cancel</Button>
            </>
          ) : (
            <Button
              disabled={!route}
              onClick={() =>
                route &&
                setDraft({
                  streams: route.streams.map((s) => ({ ...s, steps: [...s.steps] })),
                  tail: [...route.tail],
                })
              }
            >
              <Pencil size={14} aria-hidden /> Edit
            </Button>
          )}
          {route?.isCustom && !draft && (
            <Button onClick={() => void reset()}>
              <RotateCcw size={14} /> Reset
            </Button>
          )}
        </div>
      }
    >
      {shown && (
        <Card>
          <Diagram route={shown} />
          <p className="mt-2 text-[10px] text-ink-3">{shown.disclaimer}</p>
        </Card>
      )}
      {draft && (
        <Card
          className="mt-4"
          title="Edit route"
          hint="Changes the diagram and the 3D route, not the simulation."
        >
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {draft.streams.map((s, i) => (
              <StepList
                key={s.name}
                title={s.name}
                steps={s.steps}
                unused={unused}
                onChange={(steps) =>
                  setDraft({
                    ...draft,
                    streams: draft.streams.map((x, j) => (j === i ? { ...x, steps } : x)),
                  })
                }
              />
            ))}
            <StepList
              title="After merge"
              steps={draft.tail}
              unused={unused}
              onChange={(tail) => setDraft({ ...draft, tail })}
            />
          </div>
        </Card>
      )}
    </Page>
  );
}

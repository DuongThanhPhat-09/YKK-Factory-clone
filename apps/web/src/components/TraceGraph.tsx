import {
  type BatchDetailDto,
  type BatchDto,
  formatSimTime,
  materialById,
  type TraceNode,
} from '@twin/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { categoryColor } from '../scene/flow/where';
import { useUi } from '../store/ui';
import { quantityOf } from './batch';
import { Button } from './ui';

const COL = 196;
const ROW = 46;
const W = 158;
const H = 36;
const TOP = 26;
const PER_COLUMN = 10;

type Direction = 'both' | 'back' | 'forward';

interface Column {
  level: number;
  shown: TraceNode[];
  more: number;
}

/** Columns from earliest to latest, largest contribution first. */
export function traceColumns(nodes: readonly TraceNode[], direction: Direction): Column[] {
  const kept = nodes.filter(
    (n) => n.level === 0 || (direction !== 'forward' && n.level < 0) || (direction !== 'back' && n.level > 0),
  );
  const levels = [...new Set(kept.map((n) => n.level))].sort((a, b) => a - b);
  return levels.map((level) => {
    const all = kept
      .filter((n) => n.level === level)
      .sort(
        (a, b) => a.batch.material.localeCompare(b.batch.material) || a.batch.id.localeCompare(b.batch.id),
      );
    // Every material keeps at least one place before the list is cut off.
    const first = all.filter((n, i) => all.findIndex((x) => x.batch.material === n.batch.material) === i);
    const rest = all.filter((n) => !first.includes(n));
    const picked = new Set([...first, ...rest].slice(0, PER_COLUMN));
    return { level, shown: all.filter((n) => picked.has(n)), more: all.length - picked.size };
  });
}

const tip = (b: BatchDto) =>
  `${b.id}\n${materialById.get(b.material)!.name}, ${quantityOf(b.initialQuantity, b.unit)}\n${b.location}\nCreated ${formatSimTime(b.createdAt)}`;

/** What a batch was made from, on the left, and what was made from it, on the right. */
export function TraceGraph({ detail }: { detail: BatchDetailDto }) {
  const select = useUi((s) => s.selectBatch);
  const [direction, setDirection] = useState<Direction>('both');
  const box = useRef<HTMLDivElement>(null);
  const { columns, at, height } = useMemo(() => {
    const columns = traceColumns(detail.nodes, direction);
    const rows = Math.max(1, ...columns.map((c) => c.shown.length + (c.more > 0 ? 0.6 : 0)));
    const at = new Map<string, { x: number; y: number }>();
    columns.forEach((c, i) => {
      const top = ((rows - c.shown.length) * ROW) / 2;
      c.shown.forEach((n, k) => at.set(n.batch.id, { x: i * COL, y: TOP + top + k * ROW }));
    });
    return { columns, at, height: TOP + rows * ROW + 6 };
  }, [detail, direction]);
  const id = detail.batch.id;
  // Brings the batch itself into view.
  const x = at.get(id)?.x ?? 0;
  useEffect(() => {
    if (box.current) box.current.scrollLeft = x - box.current.clientWidth / 2 + W / 2;
  }, [id, direction, x]);
  const links = detail.links.filter((l) => at.has(l.parentId) && at.has(l.childId));
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {(
          [
            ['both', 'Both ways'],
            ['back', 'Where it came from'],
            ['forward', 'Where it went'],
          ] as const
        ).map(([d, label]) => (
          <Button
            key={d}
            aria-pressed={direction === d}
            className={direction === d ? 'border-accent text-accent' : ''}
            onClick={() => setDirection(d)}
          >
            {label}
          </Button>
        ))}
        <span className="text-[11px] text-ink-3">
          {detail.nodes.length - 1} related batches
          {detail.truncated && ', main contributors only'}
        </span>
      </div>
      <div ref={box} className="overflow-x-auto rounded-lg border border-line bg-[#0b1220] p-2">
        <svg
          width={columns.length * COL - (COL - W) + 4}
          height={height}
          role="group"
          aria-label={`Traceability graph of ${id}`}
        >
          {columns.map((c, i) => (
            <text key={c.level} x={i * COL} y={14} fontSize={10} fill="#7486a2">
              {c.level === 0
                ? 'This batch'
                : c.level < 0
                  ? `${-c.level} step${c.level === -1 ? '' : 's'} before`
                  : `${c.level} step${c.level === 1 ? '' : 's'} after`}
              {c.more > 0 && ` (${c.shown.length} of ${c.shown.length + c.more})`}
            </text>
          ))}
          {links.map((l) => {
            const a = at.get(l.parentId)!;
            const b = at.get(l.childId)!;
            const [x0, y0, x1, y1] = [a.x + W, a.y + H / 2, b.x, b.y + H / 2];
            const own = l.parentId === id || l.childId === id;
            const mid = (x0 + x1) / 2;
            return (
              <path
                key={`${l.parentId}${l.childId}`}
                d={`M${x0} ${y0}C${mid} ${y0} ${mid} ${y1} ${x1} ${y1}`}
                fill="none"
                stroke={own ? '#e6edf7' : '#3a4c6c'}
                strokeWidth={own ? 1.6 : 1}
              />
            );
          })}
          {columns.flatMap((c) =>
            c.shown.map((n) => {
              const p = at.get(n.batch.id)!;
              const b = n.batch;
              const self = b.id === id;
              return (
                <g
                  key={b.id}
                  transform={`translate(${p.x} ${p.y})`}
                  role="button"
                  tabIndex={0}
                  className="cursor-pointer"
                  onClick={() => select(b.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') select(b.id);
                  }}
                >
                  <title>{tip(b)}</title>
                  <rect
                    width={W}
                    height={H}
                    rx={5}
                    fill={self ? '#16304a' : '#111b2e'}
                    stroke={self ? '#00d4ff' : '#2a3a56'}
                  />
                  <rect
                    width={4}
                    height={H}
                    rx={2}
                    fill={categoryColor(b.material, b.status === 'REJECTED' ? 'REJECTED' : 'PROCESSING')}
                  />
                  <text x={11} y={15} fontSize={11} fill="#e6edf7">
                    {materialById.get(b.material)!.name}
                  </text>
                  <text x={11} y={29} fontSize={10} fill="#9fb0c8" fontFamily="monospace">
                    {b.id.replace(/^BATCH-\d+-/, '#')} {quantityOf(b.initialQuantity, b.unit)}
                  </text>
                </g>
              );
            }),
          )}
        </svg>
      </div>
    </div>
  );
}

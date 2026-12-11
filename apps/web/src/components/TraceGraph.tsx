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
}

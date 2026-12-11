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
}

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

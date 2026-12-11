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

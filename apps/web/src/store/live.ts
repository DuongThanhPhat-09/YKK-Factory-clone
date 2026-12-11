import {
  type AlarmDto,
  type LiveState,
  MACHINES,
  type MachinePlacement,
  type MachineStatus,
  type ServerMessage,
  type TrendPoint,
} from '@twin/shared';
import { create } from 'zustand';
import { api, useToasts } from '../api';
import { useUi } from './ui';

export type Placements = Record<string, MachinePlacement>;

interface LiveStore {
  live: LiveState | null;
  trend: TrendPoint[];
  connection: 'connecting' | 'open' | 'lost';
  placements: Placements;
  setPlacements: (rows: MachinePlacement[]) => void;
}

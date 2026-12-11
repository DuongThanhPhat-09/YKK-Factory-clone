import type { BatchDetailDto } from '@twin/shared';
import { useEffect } from 'react';
import { create } from 'zustand';
import { useResource } from '../api';
import { useUi } from './ui';

interface TraceStore {
  detail: BatchDetailDto | null;
  error: string | null;
}

/** The selected batch with its history. Loaded once, for the panels and the 3D view alike. */
export const useTrace = create<TraceStore>(() => ({ detail: null, error: null }));

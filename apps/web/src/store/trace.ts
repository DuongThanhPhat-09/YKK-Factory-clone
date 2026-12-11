import type { BatchDetailDto } from '@twin/shared';
import { useEffect } from 'react';
import { create } from 'zustand';
import { useResource } from '../api';
import { useUi } from './ui';

interface TraceStore {
  detail: BatchDetailDto | null;
  error: string | null;
}

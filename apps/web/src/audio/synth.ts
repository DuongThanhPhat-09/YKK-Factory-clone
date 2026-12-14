import type { MachineType } from '@twin/shared';

/**
 * Every sound of the factory, calculated here. Nothing is downloaded. Each is a loop of a few seconds whose end runs
 * into its beginning, quiet and dull on purpose: machines heard from across a hall, not from beside them.
 */
export type SoundId =
  | 'air'
  | 'outdoors'
  | 'press'
  | 'loom'
  | 'pump'
  | 'blower'
  | 'motor'
  | 'conveyor'
  | 'vehicle'
  | 'crane'
  | 'door'
  | 'truck';

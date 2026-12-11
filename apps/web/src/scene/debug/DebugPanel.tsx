import { checkPoint } from '@twin/shared';
import { useLive } from '../../store/live';
import { type Layer, LAYERS, useDebug } from './store';

/** What the fleet reports as wrong, and what the ground check finds. */
function Diagnostics() {
  const vehicles = useLive((s) => s.live?.flow.vehicles) ?? [];
  const placements = useLive((s) => s.placements);
  const off = vehicles.flatMap((v) => {
    const problem = checkPoint(v.position, placements);
    return problem ? [`${v.id}: ${problem}`] : [];
  });
  const blocked = vehicles
    .filter((v) => v.status === 'BLOCKED')
    .map((v) => `${v.id}: ${v.note ?? 'blocked'}`);
}

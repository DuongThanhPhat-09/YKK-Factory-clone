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
  return (
    <div className="mt-2 border-t border-line pt-2 text-[11px] text-ink-2">
      <p>
        {vehicles.length} vehicles, {vehicles.filter((v) => v.status === 'MOVING').length} moving
      </p>
      <p>{off.length === 0 ? 'All stand on a floor or the ground' : `Off the ground: ${off.join('; ')}`}</p>
      <p>{blocked.length === 0 ? 'None blocked' : `Blocked: ${blocked.join('; ')}`}</p>
    </div>
  );
}

export default function DebugPanel() {
  const { on, toggle } = useDebug();
}

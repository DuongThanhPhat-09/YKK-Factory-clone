import { checkPoint, DOOR_FAULTS, doorClearance, DOORS, machineById } from '@twin/shared';
import { useEffect, useState } from 'react';
import { openOf } from '../building/Doors';
import { playback } from '../flow/FlowGoods';
import { driveOf } from '../machines/drive';
import { machineModel, variantOf } from '../machines';
import { machineCycles } from '../machines/MachineBatch';
import { phaseOf } from '../machines/motion';
import { PHASE_LABEL, phaseAt, phasesOf } from '../machines/phases';
import { processing, statusOf, useLive } from '../../store/live';
import { useUi } from '../../store/ui';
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

/** Each door as drawn, and a way to hold one at an opening to look at it. Drawing only: nothing is sent. */
function DoorRows() {
  const live = useLive((s) => s.live?.flow.doors) ?? [];
  const { doorHold, holdDoor } = useDebug();
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="mt-2 border-t border-line pt-2 text-[11px] text-ink-2">
      <table className="w-full whitespace-nowrap">
        <thead className="text-ink-3">
          <tr>
            <th className="text-left">Door</th>
            <th className="text-left">State</th>
            <th className="text-right">Open</th>
            <th className="text-right">Clear</th>
            <th className="text-left pl-1">Vehicle</th>
          </tr>
        </thead>
        <tbody>
          {DOORS.map((d, i) => {
            const open = openOf(i, d.id);
            const c = doorClearance(d, open);
            const l = live[i];
            return (
              <tr key={d.id} title={l?.fault ? DOOR_FAULTS[l.fault].label : undefined}>
                <td>{d.id}</td>
                <td className={l?.fault ? 'text-red-400' : undefined}>{playback.doorState(i) ?? l?.state}</td>
                <td className="tnum text-right">{Math.round(open * 100)}%</td>
                <td className="tnum pl-1 text-right">
                  {c.width.toFixed(1)}×{c.height.toFixed(1)}
                </td>
                <td className="max-w-[72px] truncate pl-1" title={l?.vehicleId ?? undefined}>
                  {l?.vehicleId ?? (l?.release.length ? `↑${l.release[0]}` : '–')}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <label className="mt-1 flex items-center gap-1">
        Hold
        <select
          aria-label="Door to hold"
          value={doorHold?.id ?? ''}
          onChange={(e) =>
            holdDoor(e.target.value ? { id: e.target.value, open: doorHold?.open ?? 0.5 } : null)
          }
          className="bg-transparent"
        >
          <option value="">none</option>
          {DOORS.map((d) => (
            <option key={d.id} value={d.id}>
              {d.id}
            </option>
          ))}
        </select>
        <input
          type="range"
          aria-label="Opening held"
          min={0}
          max={100}
          step={25}
          disabled={!doorHold}
          value={Math.round((doorHold?.open ?? 0) * 100)}
          onChange={(e) => doorHold && holdDoor({ id: doorHold.id, open: Number(e.target.value) / 100 })}
        />
      </label>
    </div>
  );
}

/** What the selected machine is doing, as drawn: phase, share of the cycle, batch and goods that came by lately. */
function MachineRow() {
  const id = useUi((s) => s.machineId);
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 100);
    return () => clearInterval(timer);
  }, []);
  const def = id ? machineById.get(id) : undefined;
  if (!id || !def || def.type === 'asrs') return null;
  const drive = driveOf(id);
  const model = machineModel(def.type, variantOf(def));
  const p = phaseOf(machineCycles(drive, model));
  const phase = phaseAt(phasesOf(model), p, statusOf(id), processing(id));
  return (
    <div className="mt-2 border-t border-line pt-2 text-[11px] text-ink-2">
      <p>
        {id}: {PHASE_LABEL[phase]} <span className="tnum">({Math.round(p * 100)}%)</span>
      </p>
      <p className="truncate">Batch {drive.batch ?? '–'}</p>
      {model.rejects && (
        <p className="tnum">
          Last places {drive.rejects.bits.toString(2).padStart(12, '0').slice(-12)}, {drive.rejects.due} due
        </p>
      )}
    </div>
  );
}

export default function DebugPanel() {
  const { on, toggle } = useDebug();
  return (
    <section
      aria-label="Debug"
      className="pointer-events-auto absolute bottom-20 left-3 z-40 w-64 rounded-lg border border-line bg-[#0d1525] p-3 text-xs shadow-2xl"
    >
      <p className="mb-1.5 font-semibold text-ink">Debug (development only)</p>
      {(Object.keys(LAYERS) as Layer[]).map((l) => (
        <label key={l} className="flex items-center gap-2 py-0.5 text-ink-2">
          <input type="checkbox" checked={on[l]} onChange={() => toggle(l)} />
          <i className="size-2 rounded-sm" style={{ background: LAYERS[l].color }} />
          {LAYERS[l].label}
        </label>
      ))}
      {on.doors && <DoorRows />}
      <MachineRow />
      <Diagnostics />
    </section>
  );
}

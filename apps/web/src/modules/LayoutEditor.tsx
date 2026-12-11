import {
  buildingById,
  BUILDINGS,
  departmentsOnFloor,
  DISCLAIMER,
  footprintRect,
  MACHINES,
  machineById,
  type MachinePlacement,
  RESTRICTED_AREAS,
  validateLayout,
} from '@twin/shared';
import { Box, RotateCcw, RotateCw, Save, Undo2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { api, command } from '../api';
import { Button, Card, Page } from '../components/ui';
import { type Placements, useLive } from '../store/live';
import { useUi } from '../store/ui';

const FLOORS = BUILDINGS.flatMap((b) =>
  b.floors.map((f) => ({ ...f, label: b.floors.length > 1 ? `${b.name}, ${f.name}` : b.name })),
);
const SNAP = 0.5;
const snap = (v: number) => Math.round(v / SNAP) * SNAP;

export default function LayoutEditor() {
  const saved = useLive((s) => s.placements);
  const setPlacements = useLive((s) => s.setPlacements);
  const enter = useUi((s) => s.enter);
  const [floorId, setFloorId] = useState('F2-2');
  const [edits, setEdits] = useState<Placements>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; dx: number; dz: number } | null>(null);

  const floor = FLOORS.find((f) => f.id === floorId)!;
  const b = buildingById.get(floor.buildingId)!;
  const all = useMemo(() => ({ ...saved, ...edits }), [saved, edits]);
  const issues = useMemo(
    () => validateLayout(Object.values(all).filter((p) => machineById.has(p.machineId))),
    [all],
  );
  const bad = new Set(issues.map((i) => i.machineId));
  const machines = MACHINES.filter((m) => m.floorId === floorId);
  const changed = Object.values(edits).filter((e) => {
    const s = saved[e.machineId]!;
    return s.x !== e.x || s.z !== e.z || s.rotation !== e.rotation;
  });

  const point = (e: React.PointerEvent) => {
    const m = svg.current!.getScreenCTM()!.inverse();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return { x: p.x, z: p.y };
  };
  const update = (id: string, patch: Partial<MachinePlacement>) =>
    setEdits((x) => ({ ...x, [id]: { ...(x[id] ?? saved[id]!), ...patch } }));
  const rotate = (id: string) => update(id, { rotation: (all[id]!.rotation + 90) % 360 });

  const save = async () => {
    await command(
      async () =>
        setPlacements(
          await api<MachinePlacement[]>('/layout', {
            method: 'PUT',
            body: {
              placements: changed.map(({ machineId, x, z, rotation }) => ({ machineId, x, z, rotation })),
            },
          }),
        ),
      'Layout saved',
    );
    setEdits({});
  };
  const reset = async () => {
    setConfirmReset(false);
    await command(
      async () =>
        setPlacements(await api<MachinePlacement[]>(`/layout?floorId=${floorId}`, { method: 'DELETE' })),
      'Floor reset',
    );
    setEdits((x) =>
      Object.fromEntries(Object.entries(x).filter(([id]) => machineById.get(id)!.floorId !== floorId)),
    );
  };
  const sel = selected ? all[selected] : null;
}

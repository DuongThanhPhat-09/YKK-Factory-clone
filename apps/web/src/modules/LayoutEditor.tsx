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

  return (
    <Page
      title="Layout Editor"
      hint={DISCLAIMER}
      right={
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Floor"
            className="field text-sm"
            value={floorId}
            onChange={(e) => {
              setFloorId(e.target.value);
              setSelected(null);
            }}
          >
            {FLOORS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
          <Button
            variant="primary"
            disabled={changed.length === 0 || issues.length > 0}
            onClick={() => void save()}
          >
            <Save size={14} /> Save{changed.length > 0 && ` (${changed.length})`}
          </Button>
          <Button disabled={changed.length === 0} onClick={() => setEdits({})}>
            <Undo2 size={14} /> Discard
          </Button>
          {confirmReset ? (
            <Button variant="danger" onClick={() => void reset()}>
              Confirm reset
            </Button>
          ) : (
            <Button onClick={() => setConfirmReset(true)}>
              <RotateCcw size={14} /> Reset floor
            </Button>
          )}
          <Button onClick={() => enter(b.id, floorId)}>
            <Box size={14} aria-hidden /> 3D
          </Button>
        </div>
      }
    >
      <div className="grid gap-4 xl:grid-cols-[1fr_300px]">
        <Card>
          <svg
            ref={svg}
            viewBox={`${-b.width / 2 - 1.5} ${-b.depth / 2 - 1.5} ${b.width + 3} ${b.depth + 3}`}
            className="w-full touch-none select-none"
            style={{ maxHeight: '70vh' }}
            onPointerDown={(e) => e.target === svg.current && setSelected(null)}
            onPointerMove={(e) => {
              if (!drag.current) return;
              const p = point(e);
              update(drag.current.id, { x: snap(p.x - drag.current.dx), z: snap(p.z - drag.current.dz) });
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
          >
            <defs>
              <pattern
                id="hatch"
                width="1.2"
                height="1.2"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <rect width="0.45" height="1.2" fill="#f59e0b" opacity="0.3" />
              </pattern>
              <pattern id="grid" width="2" height="2" patternUnits="userSpaceOnUse">
                <path d="M2 0H0V2" fill="none" stroke="#1d2940" strokeWidth="0.05" />
              </pattern>
            </defs>
            <rect
              x={-b.width / 2}
              y={-b.depth / 2}
              width={b.width}
              height={b.depth}
              fill="#0d1626"
              stroke="#4a5f82"
              strokeWidth={0.4}
              pointerEvents="none"
            />
            <rect
              x={-b.width / 2}
              y={-b.depth / 2}
              width={b.width}
              height={b.depth}
              fill="url(#grid)"
              pointerEvents="none"
            />
            {departmentsOnFloor(floorId).map((d) => (
              <g key={d.id} pointerEvents="none">
                <rect
                  x={d.zone.x0}
                  y={d.zone.z0}
                  width={d.zone.x1 - d.zone.x0}
                  height={d.zone.z1 - d.zone.z0}
                  fill={d.color}
                  fillOpacity={0.06}
                  stroke={d.color}
                  strokeOpacity={0.6}
                  strokeWidth={0.12}
                />
                <text x={d.zone.x0 + 0.5} y={d.zone.z1 - 0.5} fontSize={1} fill="#9fb0c8">
                  {d.name}
                </text>
              </g>
            ))}
            {(RESTRICTED_AREAS[floorId] ?? []).map((a) => (
              <g key={a.name} pointerEvents="none">
                <rect
                  x={a.rect.x0}
                  y={a.rect.z0}
                  width={a.rect.x1 - a.rect.x0}
                  height={a.rect.z1 - a.rect.z0}
                  fill="url(#hatch)"
                  stroke="#f59e0b"
                  strokeOpacity={0.6}
                  strokeWidth={0.1}
                />
                <text x={a.rect.x0 + 0.4} y={a.rect.z0 + 1.2} fontSize={0.8} fill="#f5c469">
                  {a.name}
                </text>
              </g>
            ))}
            {machines.map((m) => {
              const p = all[m.id]!;
              const r = footprintRect(p);
              const wrong = bad.has(m.id);
              const on = selected === m.id;
              const rad = (p.rotation * Math.PI) / 180;
              const reach = p.rotation % 180 === 0 ? (r.z1 - r.z0) / 2 : (r.x1 - r.x0) / 2;
              return (
                <g
                  key={m.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${m.name}${wrong ? ', invalid position' : ''}`}
                  className="cursor-move outline-none"
                  onFocus={() => setSelected(m.id)}
                  onPointerDown={(e) => {
                    const pt = point(e);
                    drag.current = { id: m.id, dx: pt.x - p.x, dz: pt.z - p.z };
                    setSelected(m.id);
                    svg.current!.setPointerCapture(e.pointerId);
                  }}
                  onKeyDown={(e) => {
                    const step = {
                      ArrowLeft: [-SNAP, 0],
                      ArrowRight: [SNAP, 0],
                      ArrowUp: [0, -SNAP],
                      ArrowDown: [0, SNAP],
                    }[e.key];
                    if (step) {
                      e.preventDefault();
                      update(m.id, { x: p.x + step[0]!, z: p.z + step[1]! });
                    } else if (e.key.toLowerCase() === 'r') rotate(m.id);
                  }}
                >
                  <rect
                    x={r.x0}
                    y={r.z0}
                    width={r.x1 - r.x0}
                    height={r.z1 - r.z0}
                    rx={0.25}
                    fill={wrong ? '#4a1d24' : on ? '#12384a' : '#1c2b45'}
                    stroke={wrong ? '#ef4444' : on ? '#00d4ff' : '#5b76a3'}
                    strokeWidth={on || wrong ? 0.2 : 0.1}
                  />
                  <path
                    d={`M${p.x - Math.sin(rad) * reach} ${p.z + Math.cos(rad) * reach}l${-Math.sin(rad) * 0.7} ${Math.cos(rad) * 0.7}`}
                    stroke="#9fb0c8"
                    strokeWidth={0.18}
                  />
                  <text
                    x={p.x}
                    y={p.z + 0.3}
                    fontSize={0.72}
                    textAnchor="middle"
                    fill="#e6edf7"
                    pointerEvents="none"
                  >
                    {m.id}
                  </text>
                </g>
              );
            })}
          </svg>
          <p className="mt-2 text-[11px] text-ink-3">Drag, or use the arrow keys. R rotates.</p>
        </Card>
        <div className="space-y-4">
          <Card title="Machine">
            {sel && selected ? (
              <div className="space-y-3 text-xs">
                <div>
                  <b className="text-sm">{machineById.get(selected)!.name}</b>
                  <div className="font-mono text-ink-3">{selected}</div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(['x', 'z'] as const).map((axis) => (
                    <label key={axis} className="text-ink-3">
                      {axis.toUpperCase()} (m)
                      <input
                        type="number"
                        step={SNAP}
                        className="field mt-1 w-full"
                        value={sel[axis]}
                        onChange={(e) =>
                          Number.isFinite(e.target.valueAsNumber) &&
                          update(selected, { [axis]: e.target.valueAsNumber })
                        }
                      />
                    </label>
                  ))}
                </div>
                <Button className="w-full" onClick={() => rotate(selected)}>
                  <RotateCw size={14} /> Rotate ({sel.rotation}°)
                </Button>
              </div>
            ) : (
              <p className="text-xs text-ink-3">None selected</p>
            )}
          </Card>
          <Card title="Check" hint="Boundaries, overlaps and restricted areas">
            {issues.length === 0 ? (
              <p className="text-xs text-emerald-400">✓ Valid</p>
            ) : (
              <ul className="space-y-1 text-xs text-red-300">
                {[...new Set(issues.map((i) => i.message))].map((m) => (
                  <li key={m}>✕ {m}</li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </Page>
  );
}

import { DISCLAIMER, MACHINE_STATUSES } from '@twin/shared';
import {
  Box,
  Gauge,
  Grid2x2,
  Layers,
  RotateCcw,
  SquareDashed,
  Sun,
  Tag,
  TriangleAlert,
  Workflow,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useLive } from '../store/live';
import { LIGHTING_PRESETS, type LightingPreset, QUALITIES, type Quality, useUi } from '../store/ui';
import { ContextPanel } from './ContextPanel';
import { Explorer } from './Explorer';
import { FLOORS, Location } from './Location';
import { MaterialFlow } from './MaterialFlow';
import { Choices, IconButton, Popover, STATUS, StatusIcon, Tip, title } from './ui';

/** Machines by status. */
function Legend() {
  const counts = useLive((s) => {
    const c: Record<string, number> = {};
    for (const m of Object.values(s.live?.machines ?? {})) c[m.status] = (c[m.status] ?? 0) + 1;
    return MACHINE_STATUSES.map((x) => c[x] ?? 0).join();
  }).split(',');
  return (
    <ul
      aria-label="Machines by status"
      data-occluder
      className="glass pointer-events-auto hidden items-center gap-2.5 rounded-xl px-3 py-2 text-xs lg:flex"
    >
      {MACHINE_STATUSES.map((s, i) => (
        <li key={s} className={counts[i] === '0' ? 'opacity-45' : ''}>
          <Tip label={STATUS[s].label}>
            <span className="tnum flex items-center gap-1">
              <StatusIcon status={s} size={13} /> {counts[i]}
            </span>
          </Tip>
        </li>
      ))}
    </ul>
  );
}

const rule = <span aria-hidden className="mx-0.5 h-5 w-px bg-line" />;
function Toolbar() {
  const ui = useUi();
  const { preset, entered, building, floorId, showShell, showFlow, showBottlenecks, showLabels } = ui;
  const { setPreset, resetView, toggle, enter, setLighting, setQuality, lighting, quality } = ui;
  const cutaway = () => {
    if (entered) toggle('showShell');
    else if (building) enter(building);
  };
  return (
    <div
      role="toolbar"
      aria-label="3D view"
      data-occluder
      className="glass pointer-events-auto flex items-center rounded-xl p-1"
    >
      <IconButton label="Reset camera" icon={RotateCcw} onClick={resetView} />
      <IconButton label="Top view" icon={Grid2x2} on={preset === 'top'} onClick={() => setPreset('top')} />
      <IconButton label="Isometric view" icon={Box} on={preset === 'iso'} onClick={() => setPreset('iso')} />
      {rule}
      <Popover label="Floor" icon={Layers} on={entered !== null}>
        {(close) => (
          <Choices
            label="Floor"
            value={floorId}
            options={FLOORS}
            onPick={(id) => {
              enter(id.slice(0, 2) as 'F1', id);
              close();
            }}
          />
        )}
      </Popover>
      <IconButton
        label="Building cutaway"
        icon={SquareDashed}
        on={entered !== null && showShell}
        disabled={!building}
        onClick={cutaway}
      />
      {rule}
      <IconButton label="Material flow" icon={Workflow} on={showFlow} onClick={() => toggle('showFlow')} />
      <IconButton
        label="Bottlenecks"
        icon={TriangleAlert}
        on={showBottlenecks}
        onClick={() => toggle('showBottlenecks')}
      />
      <IconButton label="Labels" icon={Tag} on={showLabels} onClick={() => toggle('showLabels')} />
      {rule}
      <Popover label="Lighting" icon={Sun}>
        {(close) => (
          <Choices<LightingPreset>
            label="Lighting"
            value={lighting}
            options={LIGHTING_PRESETS.map((id) => ({ id, label: title(id) }))}
            onPick={(id) => {
              setLighting(id);
              close();
            }}
          />
        )}
      </Popover>
      <Popover label="Graphics quality" icon={Gauge}>
        {(close) => (
          <Choices<Quality>
            label="Graphics quality"
            value={quality}
            options={QUALITIES.map((id) => ({ id, label: title(id) }))}
            onPick={(id) => {
              setQuality(id);
              close();
            }}
          />
        )}
      </Popover>
    </div>
  );
}

/** Everything that floats over the 3D view. The view comes first: nothing here stays open unless it is wanted. */
export function TwinOverlay() {
  const [explorer, setExplorer] = useState(false);
  const showFlow = useUi((s) => s.showFlow);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) useUi.getState().back();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between gap-2 p-2.5">
      <div className="flex min-h-0 flex-1 items-start justify-between gap-2">
        <div className="flex max-h-full min-h-0 flex-col gap-2">
          <div className="flex">
            <Location explorer={explorer} setExplorer={setExplorer} />
          </div>
          <AnimatePresence>
            {explorer && (
              <motion.div
                key="explorer"
                className="flex min-h-0"
                initial={{ opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.16 }}
              >
                <Explorer />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        {/* A drawer from below where there is no room beside the scene. */}
        <div className="absolute inset-x-2.5 bottom-2.5 z-10 flex max-h-[60%] md:contents">
          <ContextPanel />
        </div>
      </div>
      <div className="grid grid-cols-1 items-end gap-2 lg:grid-cols-[1fr_auto_1fr]">
        <div className="flex">
          <Legend />
        </div>
        <div className="flex flex-col items-center gap-2">
          <AnimatePresence>
            {showFlow && (
              <motion.div
                key="flow"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                transition={{ duration: 0.16 }}
              >
                <MaterialFlow />
              </motion.div>
            )}
          </AnimatePresence>
          <Toolbar />
        </div>
        <div className="flex justify-center lg:justify-end">
          <span className="rounded-md bg-black/45 px-2 py-0.5 text-[10px] text-white/80">{DISCLAIMER}</span>
        </div>
      </div>
    </div>
  );
}

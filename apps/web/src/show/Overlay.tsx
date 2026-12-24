import { DISCLAIMER } from '@twin/shared';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Box,
  Clapperboard,
  Gauge,
  Grid2x2,
  Layers,
  RotateCcw,
  SquareDashed,
  Sun,
  Tag,
  Volume2,
  VolumeX,
  Workflow,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Explorer } from '../components/Explorer';
import { FLOORS, Location } from '../components/Location';
import { Choices, IconButton, Popover, Segments, title } from '../components/ui';
import { useT } from '../i18n';
import { useAudio } from '../store/audio';
import { useGraphics } from '../store/graphics';
import { useNotice } from '../store/notice';
import { useStage } from '../store/stage';
import { useTour } from '../store/tour';
import { LIGHTING_PRESETS, type LightingPreset, QUALITIES, type Quality, useUi } from '../store/ui';
import { Cards } from './Cards';
import { AdaptiveSwitch, SoundSwitch, VolumeSlider } from './controls';
import { PRODUCT_OPTIONS } from './products';
import { TourBar, TourShade } from './Tour';

const rule = <span aria-hidden className="mx-0.5 h-5 w-px bg-line" />;

function Toolbar() {
  const t = useT();
  const { preset, entered, building, floorId, showShell, showFlow, showLabels, lighting, quality } = useUi();
  const sound = useAudio((s) => s.on);
  const touring = useTour((s) => s.state !== 'off');
  const { setPreset, resetView, toggle, enter, setLighting, setQuality } = useUi.getState();
  return (
    <div
      role="toolbar"
      aria-label={t('3D view')}
      data-occluder
      className="glass pointer-events-auto flex items-center rounded-xl p-1"
    >
      <IconButton label={t('Reset camera')} icon={RotateCcw} onClick={resetView} />
      <IconButton
        label={t('Top view')}
        icon={Grid2x2}
        on={preset === 'top'}
        onClick={() => setPreset('top')}
      />
      <IconButton
        label={t('Isometric view')}
        icon={Box}
        on={preset === 'iso'}
        onClick={() => setPreset('iso')}
      />
      <IconButton
        label={t(touring ? 'Stop tour' : 'Factory tour')}
        icon={Clapperboard}
        on={touring}
        onClick={() => (touring ? useTour.getState().end() : useTour.getState().start())}
      />
      {rule}
      <Popover label={t('Floor')} icon={Layers} on={entered !== null}>
        {(close) => (
          <Choices
            label={t('Floor')}
            value={floorId}
            options={FLOORS.map((f) => ({ ...f, label: t(f.label) }))}
            onPick={(id) => {
              enter(id.slice(0, 2) as 'F1', id);
              close();
            }}
          />
        )}
      </Popover>
      <IconButton
        label={t('Building cutaway')}
        icon={SquareDashed}
        on={entered !== null && showShell}
        disabled={!building}
        onClick={() => (entered ? toggle('showShell') : building && enter(building))}
      />
      {rule}
      <IconButton
        label={t('Material flow')}
        icon={Workflow}
        on={showFlow}
        onClick={() => toggle('showFlow')}
      />
      <IconButton label={t('Labels')} icon={Tag} on={showLabels} onClick={() => toggle('showLabels')} />
      {rule}
      <Popover label={t('Lighting')} icon={Sun}>
        {(close) => (
          <Choices<LightingPreset>
            label={t('Lighting')}
            value={lighting}
            options={LIGHTING_PRESETS.map((id) => ({ id, label: t(title(id)) }))}
            onPick={(id) => {
              setLighting(id);
              close();
            }}
          />
        )}
      </Popover>
      <Popover label={t('Graphics quality')} icon={Gauge}>
        {(close) => (
          <div className="flex flex-col gap-2">
            <Choices<Quality>
              label={t('Graphics quality')}
              value={quality}
              options={QUALITIES.map((id) => ({ id, label: t(title(id)) }))}
              onPick={(id) => {
                setQuality(id);
                close();
              }}
            />
            <div className="border-t border-line px-1 pt-2">
              <p className="mb-1 text-[11px] whitespace-nowrap text-ink-2">{t('Adjust when slow')}</p>
              <AdaptiveSwitch />
            </div>
          </div>
        )}
      </Popover>
      <Popover label={t('Sound')} icon={sound ? Volume2 : VolumeX} on={sound}>
        {() => (
          <div className="flex flex-col gap-2 p-1">
            <SoundSwitch />
            <VolumeSlider />
          </div>
        )}
      </Popover>
    </div>
  );
}

/** Which product's way through the factory is lit up. */
function Route() {
  const t = useT();
  const route = useUi((s) => s.route);
  const { setRoute, setFlowMode } = useUi.getState();
  return (
    <div data-occluder className="glass pointer-events-auto rounded-xl p-1.5">
      <Segments
        label={t('Product')}
        value={route ?? 'all'}
        options={[
          { id: 'all' as const, label: t('All products') },
          ...PRODUCT_OPTIONS.map((p) => ({ ...p, label: t(p.label) })),
        ]}
        onPick={(id) => (id === 'all' ? setFlowMode('overview') : setRoute(id))}
      />
    </div>
  );
}

/**
 * Says so when a floor, or another graphics quality, is not ready at once. A floor usually is, and nothing is seen of
 * this; another quality takes a second or two, while the picture goes on as it was and can be moved about.
 */
function Preparing() {
  const t = useT();
  const target = useStage((s) => (s.phase === 'PREPARING' ? s.target : null));
  const changing = useUi((s) => s.quality !== s.drawnQuality);
  const graphics = useGraphics((s) => s.phase === 'ready' || s.phase === 'starting') && changing;
  const floor = FLOORS.find((f) => f.id === target);
  const text = floor
    ? t('Preparing {what}…', { what: t(floor.label) })
    : graphics
      ? t('Preparing graphics…')
      : null;
  return (
    <AnimatePresence>
      {text && (
        <motion.div
          role="status"
          className="glass rounded-lg px-3 py-1.5 text-xs text-ink-2"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { delay: 0.25, duration: 0.15 } }}
          exit={{ opacity: 0, transition: { duration: 0.1 } }}
        >
          {text}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** A short confirmation, such as "Machine paused". It is read out by screen readers and goes by itself. */
function Notice() {
  const { text, seq } = useNotice();
  return (
    <div role="status" aria-live="polite" className="flex justify-center">
      <AnimatePresence>
        {text && (
          <motion.div
            key={seq}
            className="glass rounded-lg px-3 py-1.5 text-xs font-medium text-ink"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.14 } }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
          >
            {text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** What floats over the 3D view. The view comes first: nothing stays open here unless it is wanted. */
export function Overlay() {
  const t = useT();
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
    <>
      <TourShade />
      <div className="pointer-events-none absolute inset-x-0 top-14 z-10 flex justify-center md:top-2.5">
        <TourBar />
      </div>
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
            <Cards />
          </div>
        </div>
        <div className="grid grid-cols-1 items-end gap-2 lg:grid-cols-[1fr_auto_1fr]">
          <span className="hidden lg:block" />
          <div className="flex flex-col items-center gap-2">
            <Preparing />
            <Notice />
            {showFlow && <Route />}
            <Toolbar />
          </div>
          <div className="flex justify-center lg:justify-end">
            <span className="rounded-md bg-black/60 px-2 py-0.5 text-center text-[10px] text-white/80">
              {t('Fictional factory, made as a demonstration')} · {t(DISCLAIMER)}
            </span>
          </div>
        </div>
      </div>
    </>
  );
}

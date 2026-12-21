import { AdaptiveDpr, PerformanceMonitor } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { BUILDINGS, YARD } from '@twin/shared';
import { lazy, Suspense, useEffect, useRef } from 'react';
import { drawn, useGraphics } from '../store/graphics';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';
import { QualityStage } from './QualityStage';
import { AdaptiveQuality } from './AdaptiveQuality';
import { Contacts } from './building/Ambience';
import { Exterior } from './building/Exterior';
import { Doors } from './building/Doors';
import { Lifts } from './building/Logistics';
import { CameraRig } from './camera/CameraRig';
import { TourCamera } from './camera/TourCamera';
import { DEBUG, useDebug } from './debug/store';
import { Lighting } from './environment/Lighting';
import { Site } from './environment/Site';
import { dissolve } from './floors/dissolve';
import { Floors } from './floors/Floors';
import { FlowFocus } from './flow/FlowFocus';
import { Goods, motions, playback } from './flow/FlowGoods';
import { GraphicsBoundary, GraphicsFailure, Restoring } from './GraphicsFailure';
import { LabelLayer } from './Label';
import { driveOf } from './machines/drive';
import { People } from './people/People';
import { createRenderer, TONE_MAPPING } from './renderer';
import { SoundStage } from './SoundStage';

const loadEffects = () => import('./effects/PostProcessing');
const Effects = lazy(loadEffects);
const DebugScene = import.meta.env.DEV ? lazy(() => import('./debug/DebugScene')) : null;

/** Exposes renderer counters, for measuring rather than guessing. */
function RendererProbe() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const get = useThree((s) => s.get);
  useEffect(() => {
    if (import.meta.env.DEV)
      Object.assign(window, {
        __twinRenderer: gl,
        __twinScene: scene,
        __twinUi: useUi,
        __twinLive: useLive,
        __twinGet: get,
        __twinMotions: motions,
        __twinPlayback: playback,
        __twinDrive: driveOf,
        __twinDebug: useDebug,
      });
  }, [gl, scene, get]);
  return null;
}

/** Pictures that have to come out before the renderer is taken to work. */
const PROOF = 3;

/** Says when the first pictures have been drawn. What asks more of the graphics card waits for that. */
function FirstPictures() {
  const n = useRef(0);
  useFrame(({ gl }) => {
    // Counted before each is drawn.
    if (n.current <= PROOF && !gl.getContext().isContextLost() && ++n.current > PROOF) drawn();
  });
  return null;
}

const DPR: Record<string, [number, number]> = { LOW: [0.75, 1], MEDIUM: [1, 1.25], HIGH: [1, 1.75] };

export default function Scene({ active }: { active: boolean }) {
  const quality = useUi((s) => s.drawnQuality);
  const walked = useLive((s) => s.live?.flow.people !== undefined);
  const post = quality === 'HIGH';
  const phase = useGraphics((s) => s.phase);
  const canvas = useGraphics((s) => s.canvas);
  // Without a canvas, nothing of the one before is kept on the graphics card.
  if (phase === 'failed') return <GraphicsFailure />;
  return (
    <>
      <Canvas
        key={generation}
        frameloop={active ? 'always' : 'never'}
        shadows={quality === 'LOW' ? false : 'soft'}
        dpr={DPR[quality]!}
        gl={{
          antialias: true,
          stencil: true,
          powerPreference: 'high-performance',
          toneMapping: TONE_MAPPING,
          toneMappingExposure: 1.05,
        }}
        // Asking for compiler messages makes the browser wait for the graphics driver.
        onCreated={({ gl }) => {
          gl.debug.checkShaderErrors = import.meta.env.DEV;
        }}
        camera={{ fov: 38, near: 0.5, far: 900, position: [-94, 144, 258] }}
      >
        <PerformanceMonitor>
          <AdaptiveDpr />
        </PerformanceMonitor>
        <Lighting />
        <CameraRig />
        <TourCamera />
        <AdaptiveQuality />
        <QualityStage loadEffects={loadEffects} toneMapping={TONE_MAPPING} />
        <RendererProbe />
        <ContextGuard onRestored={restart} />
        <Suspense fallback={null}>
          <Site />
          {BUILDINGS.map((b) => (
            <Exterior key={b.id} b={b} />
          ))}
          <Floors />
          <Goods />
          <Contacts />
          {walked && <People floorId={YARD} />}
          <Lifts />
          <Doors />
          <FlowFocus />
          <SoundStage />
          {DebugScene && DEBUG && <DebugScene />}
          {post && <Effects />}
        </Suspense>
      </Canvas>
      <canvas
        ref={(el) => {
          dissolve.el = el;
        }}
        aria-hidden
        className="pointer-events-none absolute inset-0 h-full w-full"
        style={{ opacity: 0 }}
      />
      <LabelLayer />
    </>
  );
}

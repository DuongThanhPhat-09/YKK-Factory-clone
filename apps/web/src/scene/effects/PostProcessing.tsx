import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';

/** HIGH preset only: ambient occlusion, restrained bloom, anti-aliasing. */
export default function Effects() {
  return (
    <EffectComposer multisampling={0} stencilBuffer>
      <N8AO halfRes aoRadius={1.6} distanceFalloff={1} intensity={2.2} quality="medium" />
      <Bloom luminanceThreshold={1.05} luminanceSmoothing={0.2} intensity={0.35} mipmapBlur />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <SMAA />
      <Vignette offset={0.25} darkness={0.45} />
    </EffectComposer>
  );
}

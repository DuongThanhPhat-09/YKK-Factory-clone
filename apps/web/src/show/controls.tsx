import { Switch } from '../components/ui';
import { useT } from '../i18n';
import { useDegraded } from '../scene/quality';
import { useAudio } from '../store/audio';
import { useUi } from '../store/ui';

export function SoundSwitch() {
  const t = useT();
  const on = useAudio((s) => s.on);
  return <Switch label={t(on ? 'Sound on' : 'Sound off')} on={on} onChange={useAudio.getState().setOn} />;
}

export function VolumeSlider() {
  const t = useT();
  const { on, volume, setVolume } = useAudio();
  return (
    <input
      type="range"
      aria-label={t('Volume')}
      aria-valuetext={`${Math.round(volume * 100)}%`}
      min={0}
      max={100}
      step={5}
      value={Math.round(volume * 100)}
      disabled={!on}
      onChange={(e) => setVolume(Number(e.target.value) / 100)}
      className="h-5 w-32 accent-accent disabled:opacity-40"
    />
  );
}

/** Says what it is doing, since the picture changes by itself. */
export function AdaptiveSwitch() {
  const t = useT();
  const on = useUi((s) => s.adaptive);
  const level = useDegraded((s) => s.level);
  return (
    <Switch
      label={on && level > 0 ? t('Reduced ({n} of 3)', { n: level }) : t(on ? 'On' : 'Off')}
      on={on}
      onChange={useUi.getState().setAdaptive}
    />
  );
}

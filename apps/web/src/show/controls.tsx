import { Switch } from '../components/ui';
import { useDegraded } from '../scene/quality';
import { useAudio } from '../store/audio';
import { useUi } from '../store/ui';

const onOff = (on: boolean) => (on ? 'On' : 'Off');

export function SoundSwitch() {
  const on = useAudio((s) => s.on);
  return <Switch label={`Sound ${onOff(on).toLowerCase()}`} on={on} onChange={useAudio.getState().setOn} />;
}

export function VolumeSlider() {
  const { on, volume, setVolume } = useAudio();
  return (
    <input
      type="range"
      aria-label="Volume"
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
  const on = useUi((s) => s.adaptive);
  const level = useDegraded((s) => s.level);
  return (
    <Switch
      label={on && level > 0 ? `Reduced (${level} of 3)` : onOff(on)}
      on={on}
      onChange={useUi.getState().setAdaptive}
    />
  );
}

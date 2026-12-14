import { Switch } from '../components/ui';
import { useDegraded } from '../scene/quality';
import { useAudio } from '../store/audio';
import { useUi } from '../store/ui';

const onOff = (on: boolean) => (on ? 'On' : 'Off');

export function SoundSwitch() {
  const on = useAudio((s) => s.on);
}

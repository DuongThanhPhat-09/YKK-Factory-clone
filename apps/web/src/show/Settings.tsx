import { INDEPENDENCE_NOTICE } from '@twin/shared';
import type { ReactNode } from 'react';
import { Button, Card, Segments, Switch, title } from '../components/ui';
import { order } from '../sim/link';
import { SPEEDS } from '../sim/runner';
import { useLive } from '../store/live';
import { LIGHTING_PRESETS, QUALITIES, useUi } from '../store/ui';
import { useTour } from '../store/tour';
import { AdaptiveSwitch, SoundSwitch, VolumeSlider } from './controls';
import { Sheet } from './Sheet';

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-center justify-between gap-3 border-b border-line/60 py-2.5 text-xs last:border-0">
    <span className="text-ink-2">{label}</span>
    {children}
  </div>
);
const onOff = (on: boolean) => (on ? 'On' : 'Off');

export default function Settings() {
  const { quality, lighting, showLabels, showShell } = useUi();
  const { setQuality, setLighting, toggle } = useUi.getState();
  const running = useLive((s) => s.live?.running ?? false);
  const speed = useLive((s) => s.live?.speed ?? 1);
  return (
    <Sheet title="Settings">
      <div className="grid max-w-4xl gap-4 md:grid-cols-2">
        <Card title="Display">
          <Row label="Graphics">
            <Segments
              label="Graphics quality"
              value={quality}
              options={QUALITIES.map((id) => ({ id, label: title(id) }))}
              onPick={setQuality}
            />
          </Row>
          <Row label="Adjust when slow">
            <AdaptiveSwitch />
          </Row>
          <Row label="Lighting">
            <Segments
              label="Lighting"
              value={lighting}
              options={LIGHTING_PRESETS.map((id) => ({ id, label: title(id) }))}
              onPick={setLighting}
            />
          </Row>
          <Row label="Labels">
            <Switch label={onOff(showLabels)} on={showLabels} onChange={() => toggle('showLabels')} />
          </Row>
          <Row label="See-through walls inside">
            <Switch label={onOff(showShell)} on={showShell} onChange={() => toggle('showShell')} />
          </Row>
        </Card>
        <Card title="Simulation">
          <Row label="Running">
            <Switch
              label={onOff(running)}
              on={running}
              onChange={(on) => order({ action: on ? 'resume' : 'pause' })}
            />
          </Row>
          <Row label="Speed">
            <Segments
              label="Simulation speed"
              value={speed}
              options={SPEEDS.map((x) => ({ id: x as number, label: `${x}×` }))}
              onPick={(x) => order({ action: 'speed', speed: x })}
            />
          </Row>
          <Row label="From the beginning">
            <Button onClick={() => order({ action: 'reset' })}>Start again</Button>
          </Row>
        </Card>
        <Card title="Sound">
          <Row label="Factory sounds">
            <SoundSwitch />
          </Row>
          <Row label="Volume">
            <VolumeSlider />
          </Row>
        </Card>
        <Card title="Tour">
          <Row label="All departments, about three minutes">
            <Button
              onClick={() => {
                useUi.getState().setModule('twin');
                useTour.getState().start();
              }}
            >
              Start tour
            </Button>
          </Row>
        </Card>
        <Card title="About" className="md:col-span-2">
          <p className="text-xs leading-relaxed text-ink-2">
            {INDEPENDENCE_NOTICE} The buildings, process steps, speeds and stock levels are invented for
            demonstration. The simulation runs in this browser. It sends and saves nothing, and it is not
            connected to any real equipment.
          </p>
        </Card>
      </div>
    </Sheet>
  );
}

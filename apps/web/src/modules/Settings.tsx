import { formatSimTime } from '@twin/shared';
import { type ReactNode, useState } from 'react';
import { control } from '../components/TopBar';
import { Button, Card, Page, Segments, Switch, title } from '../components/ui';
import { useLive } from '../store/live';
import { LIGHTING_PRESETS, QUALITIES, useUi } from '../store/ui';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line/60 py-2.5 text-xs last:border-0">
      <span className="text-ink-2">{label}</span>
      {children}
    </div>
  );
}

const onOff = (on: boolean) => (on ? 'On' : 'Off');

export default function Settings() {
  const ui = useUi();
  const running = useLive((s) => s.live?.running ?? false);
  const speed = useLive((s) => s.live?.speed ?? 1);
  const clock = useLive((s) => formatSimTime(s.live?.t ?? 0));
  const [confirm, setConfirm] = useState(false);
  return (
    <Page title="Settings">
      <div className="grid max-w-4xl gap-4 md:grid-cols-2">
        <Card title="Simulation">
          <Row label="Clock">
            <span className="tnum font-mono">{clock}</span>
          </Row>
          <Row label="Running">
            <Switch
              label={onOff(running)}
              on={running}
              onChange={(on) => void control({ action: on ? 'resume' : 'pause' })}
            />
          </Row>
          <Row label="Speed">
            <Segments
              label="Simulation speed"
              value={speed}
              options={[1, 2, 5].map((x) => ({ id: x, label: `${x}×` }))}
              onPick={(x) => void control({ action: 'speed', speed: x })}
            />
          </Row>
          <Row label="Reset">
            {confirm ? (
              <Button
                variant="danger"
                autoFocus
                onBlur={() => setConfirm(false)}
                onClick={() => {
                  setConfirm(false);
                  void control({ action: 'reset' }, 'Simulation reset');
                }}
              >
                Confirm reset
              </Button>
            ) : (
              <Button onClick={() => setConfirm(true)}>Reset simulation</Button>
            )}
          </Row>
        </Card>
        <Card title="Display">
          <Row label="Graphics">
            <Segments
              label="Graphics quality"
              value={ui.quality}
              options={QUALITIES.map((id) => ({ id, label: title(id) }))}
              onPick={ui.setQuality}
            />
          </Row>
          <Row label="Lighting">
            <Segments
              label="Lighting"
              value={ui.lighting}
              options={LIGHTING_PRESETS.map((id) => ({ id, label: title(id) }))}
              onPick={ui.setLighting}
            />
          </Row>
          <Row label="Labels">
            <Switch
              label={onOff(ui.showLabels)}
              on={ui.showLabels}
              onChange={() => ui.toggle('showLabels')}
            />
          </Row>
          <Row label="See-through walls">
            <Switch label={onOff(ui.showShell)} on={ui.showShell} onChange={() => ui.toggle('showShell')} />
          </Row>
        </Card>
      </div>
    </Page>
  );
}

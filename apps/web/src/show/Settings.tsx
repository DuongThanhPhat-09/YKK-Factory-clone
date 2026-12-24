import { INDEPENDENCE_NOTICE } from '@twin/shared';
import type { ReactNode } from 'react';
import { Button, Card, Segments, Switch, title } from '../components/ui';
import { LANGUAGES, useLanguage, useT } from '../i18n';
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
export default function Settings() {
  const t = useT();
  const { language, setLanguage } = useLanguage();
  const { quality, lighting, showLabels, showShell } = useUi();
  const { setQuality, setLighting, toggle } = useUi.getState();
  const running = useLive((s) => s.live?.running ?? false);
  const speed = useLive((s) => s.live?.speed ?? 1);
  return (
    <Sheet title={t('Settings')}>
      <div className="grid max-w-4xl gap-4 md:grid-cols-2">
        <Card title={t('Display')}>
          <Row label={t('Language')}>
            <Segments label={t('Language')} value={language} options={LANGUAGES} onPick={setLanguage} />
          </Row>
          <Row label={t('Graphics')}>
            <Segments
              label={t('Graphics quality')}
              value={quality}
              options={QUALITIES.map((id) => ({ id, label: t(title(id)) }))}
              onPick={setQuality}
            />
          </Row>
          <Row label={t('Adjust when slow')}>
            <AdaptiveSwitch />
          </Row>
          <Row label={t('Lighting')}>
            <Segments
              label={t('Lighting')}
              value={lighting}
              options={LIGHTING_PRESETS.map((id) => ({ id, label: t(title(id)) }))}
              onPick={setLighting}
            />
          </Row>
          <Row label={t('Labels')}>
            <Switch
              label={t(showLabels ? 'On' : 'Off')}
              on={showLabels}
              onChange={() => toggle('showLabels')}
            />
          </Row>
          <Row label={t('See-through walls inside')}>
            <Switch label={t(showShell ? 'On' : 'Off')} on={showShell} onChange={() => toggle('showShell')} />
          </Row>
        </Card>
        <Card title={t('Simulation')}>
          <Row label={t('Running')}>
            <Switch
              label={t(running ? 'On' : 'Off')}
              on={running}
              onChange={(on) => order({ action: on ? 'resume' : 'pause' })}
            />
          </Row>
          <Row label={t('Speed')}>
            <Segments
              label={t('Simulation speed')}
              value={speed}
              options={SPEEDS.map((x) => ({ id: x as number, label: `${x}×` }))}
              onPick={(x) => order({ action: 'speed', speed: x })}
            />
          </Row>
          <Row label={t('From the beginning')}>
            <Button onClick={() => order({ action: 'reset' })}>{t('Start again')}</Button>
          </Row>
        </Card>
        <Card title={t('Sound')}>
          <Row label={t('Factory sounds')}>
            <SoundSwitch />
          </Row>
          <Row label={t('Volume')}>
            <VolumeSlider />
          </Row>
        </Card>
        <Card title={t('Tour')}>
          <Row label={t('All departments, about three minutes')}>
            <Button
              onClick={() => {
                useUi.getState().setModule('twin');
                useTour.getState().start();
              }}
            >
              {t('Start tour')}
            </Button>
          </Row>
        </Card>
        <Card title={t('About')} className="md:col-span-2">
          <p className="text-xs leading-relaxed text-ink-2">
            {t(INDEPENDENCE_NOTICE)}{' '}
            {t(
              'The buildings, process steps, speeds and stock levels are invented for demonstration. The simulation runs in this browser. It sends nothing, keeps only your settings in this browser, and is not connected to any real equipment.',
            )}
          </p>
        </Card>
      </div>
    </Sheet>
  );
}

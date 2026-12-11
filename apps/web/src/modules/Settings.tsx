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
}

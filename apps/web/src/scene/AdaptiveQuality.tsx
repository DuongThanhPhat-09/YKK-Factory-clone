import { useFrame } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { useUi } from '../store/ui';
import { Adaptive, degraded, useDegraded } from './quality';

const apply = (level: number) => {
  degraded.level = level;
  if (useDegraded.getState().level !== level) useDegraded.setState({ level });
};

/** Leaves things out when the picture is slow for long. The chosen quality stays the base, and starts it afresh. */
export function AdaptiveQuality() {
  const on = useUi((s) => s.adaptive);
  const quality = useUi((s) => s.drawnQuality);
  const [judge] = useState(() => new Adaptive());
  useEffect(() => {
    judge.reset();
    apply(0);
    return () => apply(0);
  }, [judge, on, quality]);
  useFrame((_, dt) => {
    if (on && judge.feed(dt)) apply(judge.level);
  });
  return null;
}

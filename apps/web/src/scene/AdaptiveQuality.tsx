import { useFrame } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { useUi } from '../store/ui';
import { Adaptive, degraded, useDegraded } from './quality';

const apply = (level: number) => {
  degraded.level = level;
  if (useDegraded.getState().level !== level) useDegraded.setState({ level });
};

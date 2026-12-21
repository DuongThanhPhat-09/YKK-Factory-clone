import { LoaderCircle, MonitorX } from 'lucide-react';
import { Component, type ReactNode } from 'react';
import { type FailureKind, retry, useGraphics } from '../store/graphics';
import { GraphicsError } from './renderer';

const WHAT: Record<FailureKind, string> = {
  unsupported: 'This browser cannot show 3D graphics (WebGL 2).',
};

import { LoaderCircle, MonitorX } from 'lucide-react';
import { Component, type ReactNode } from 'react';
import { type FailureKind, retry, useGraphics } from '../store/graphics';
import { GraphicsError } from './renderer';

const WHAT: Record<FailureKind, string> = {
};

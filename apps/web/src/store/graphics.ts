import { create } from 'zustand';
import { say } from './notice';
import { startingQuality, useUi } from './ui';

/**
 * Whether there is a 3D picture. A browser gives one out, refuses it, or takes it away again: when the process that
 * draws for all its tabs has crashed a few times, it refuses every page until it is started anew, however healthy the
 * graphics card is.
 *
 * starting → ready → lost → starting → …, and failed from any of them. Nothing leaves `failed` but `retry`, which
 * someone has to ask for.
 */
export type GraphicsPhase = 'starting' | 'ready' | 'lost' | 'failed';

// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GraphicsBoundary, GraphicsFailure } from '../src/scene/GraphicsFailure';
import { createRenderer, GraphicsError } from '../src/scene/renderer';
import * as G from '../src/store/graphics';
import { startingQuality, useUi } from '../src/store/ui';

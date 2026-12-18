// @vitest-environment jsdom
import { MACHINES, type MachineStatus, type ServerMessage } from '@twin/shared';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

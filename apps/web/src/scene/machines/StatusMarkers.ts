import {
  type MachineDef,
  type MachinePlacement,
  type MachineStatus,
  PROFILES,
  STATUS_COLORS,
} from '@twin/shared';
import * as THREE from 'three';
import { statusOf } from '../../store/live';
import { Builder, type V3 } from '../kit';
import { MATERIALS } from '../materials/surfaces';
import { canvasTexture } from '../materials/textures';

const noRaycast = () => null;

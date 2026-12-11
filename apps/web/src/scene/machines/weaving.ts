import { arcX, range, type V3 } from '../kit';
import { build, CHROME, DARK, IRON, type MachineModel, moving, PAINT, PI, STEEL, TAPE } from './types';

/*
 * Conceptual equipment, drawn from the general principle of each process step and not from any real product.
 * Local axes: x = width, y = up, z = depth with the operator at +z. The origin is on the floor.
 */
const YARN = '#ece4d0';
const YARNS = [YARN, '#f6f1e6', '#d4e2e7', '#e5d6c6'];
const FLANGE = '#4f7f9a';

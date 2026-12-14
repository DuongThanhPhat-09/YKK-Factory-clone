import { BENCH, FURNITURE, type Store, STORES, type Furniture, furnitureSize, TABLE } from '@twin/shared';
import { shelf } from '../environment/props';
import { Builder, type Part, range } from '../kit';
import { BOX, CARTON } from './pose';

/** In the frame of a piece of furniture +x is the side people stand on, and y = 0 the floor. */
function table(b: Builder): void {
  const { width, depth, height } = TABLE;
  b.body('#aab4be', [depth, 0.035, width], [0, height - 0.018, 0], 0.01, 'metal');
  b.box('metal', '#8e99a6', [depth - 0.08, 0.02, width - 0.08], [0, 0.26, 0]);
}

import { BENCH, FURNITURE, type Store, STORES, type Furniture, furnitureSize, TABLE } from '@twin/shared';
import { shelf } from '../environment/props';
import { Builder, type Part, range } from '../kit';
import { BOX, CARTON } from './pose';

/** In the frame of a piece of furniture +x is the side people stand on, and y = 0 the floor. */
function table(b: Builder): void {
  const { width, depth, height } = TABLE;
}

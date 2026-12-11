/**
 * Conceptual process graph: stages connected through finite buffers, plus three automated warehouses.
 * Everything here is an illustrative assumption. Quantities are per simulated minute.
 */
import type { ProductRouteDto } from './types';

export type ProductId = 'coil' | 'vislon' | 'metal';

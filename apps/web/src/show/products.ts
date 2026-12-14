import { type ProductId, PRODUCTS } from '@twin/shared';

export const PRODUCT_OPTIONS: { id: ProductId; label: string; color: string }[] = PRODUCTS.map((p) => ({
  id: p.id,
  label: p.name.replace(' Zipper', ''),
  color: p.color,
}));

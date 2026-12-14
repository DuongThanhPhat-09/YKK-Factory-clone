import {
  CONTAINER,
  containersFor,
  containersOnPallet,
  containersStored,
  itemMaterial,
  PALLET_STACK,
  palletLimit,
  slotCount,
  STAND,
  standsRect,
  type WarehouseDef,
  WAREHOUSES,
} from '@twin/shared';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { withLod } from '../src/scene/kit';
import { outputStands, STAND_CAPACITY, Stands, standsOf } from '../src/scene/flow/where';
import { onPallet, PALLET, PALLET_H, unitLoad } from '../src/scene/warehouse/loads';
import { BAY, LEVEL, RACK_D, slotPosition } from '../src/scene/warehouse/slots';
import { RackStock } from '../src/scene/warehouse/stock';

const items = WAREHOUSES.flatMap((w) => w.items.map((item) => [`${w.id} ${item.id}`, item] as const));
/** Underside of the beam above a place, from the level the pallet stands on. */
const HEADROOM = LEVEL - 0.155;
/** Free width between the uprights of a bay. */
const BETWEEN = BAY - 0.14;

describe('from quantity to pallets and containers', () => {
  it.each(items)('%s: a pallet carries as many containers as its quantity fills', (_, item) => {
    const n = containersOnPallet(item);
    expect(n).toBe(containersFor(itemMaterial(item), item.palletQty));
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(PALLET_STACK[0] * PALLET_STACK[1] * PALLET_STACK[2]);
    // Containers, never single products.
    expect(n).toBeLessThan(item.palletQty);
  });

  it('counts containers from what is in the places, and nothing for empty ones', () => {
    const w = WAREHOUSES.find((x) => x.id === 'WH2')!;
    const [tape, coil] = w.items;
    expect(containersStored(w, [-1, -1, -1])).toBe(0);
    expect(containersStored(w, [0, -1, 1, 0])).toBe(
      2 * containersOnPallet(tape!) + containersOnPallet(coil!),
    );
  });

  it('never allows more pallets than there are places', () => {
    for (const w of WAREHOUSES) expect(palletLimit(w)).toBeLessThanOrEqual(slotCount(w));
  });
});

describe('a pallet in the racks', () => {
  it.each(items)('%s: stands on its place and fits between beams and uprights', (_, item) => {
    for (const [lod, plain] of [
      [0, true],
      [1, true],
      [1, false],
      [2, false],
    ] as const) {
      const box = new THREE.Box3();
      for (const p of withLod(lod, () => unitLoad(item, plain))) {
        p.geometry.computeBoundingBox();
        box.union(p.geometry.boundingBox!);
      }
      expect(box.min.y).toBeCloseTo(0, 6);
      expect(box.max.y).toBeLessThan(HEADROOM);
      expect(box.max.x - box.min.x).toBeLessThanOrEqual(RACK_D);
      expect(box.max.z - box.min.z).toBeLessThanOrEqual(BETWEEN);
    }
  });

  it('carries its containers on the deck, side by side, without overlap', () => {
    const n = PALLET_STACK[0] * PALLET_STACK[1] * PALLET_STACK[2];
    const spots = Array.from({ length: n }, (_, i) => onPallet(i));
    for (const [i, a] of spots.entries()) {
      expect(a[1]).toBeGreaterThanOrEqual(PALLET_H);
      expect(Math.abs(a[0]) + CONTAINER.length / 2).toBeLessThanOrEqual(PALLET.x / 2);
      expect(Math.abs(a[2]) + CONTAINER.width / 2).toBeLessThanOrEqual(PALLET.z / 2);
      // The upper layer stands on the lower one.
      if (a[1] > PALLET_H + 1e-9)
        expect(
          spots.some(
            (b) => b[0] === a[0] && b[2] === a[2] && a[1] - b[1] < CONTAINER.height + 1e-9 && a[1] > b[1],
          ),
        ).toBe(true);
      for (const b of spots.slice(i + 1))
        expect(
          Math.abs(a[0] - b[0]) >= CONTAINER.length - 1e-9 ||
            Math.abs(a[1] - b[1]) >= CONTAINER.height - 1e-9 ||
            Math.abs(a[2] - b[2]) >= CONTAINER.width - 1e-9,
        ).toBe(true);
    }
  });
});

describe('what the racks show', () => {
  const at = [9, 9, 9] as const;
  const far = new THREE.Vector3(0, 0, 200);
  const slotsOf = (w: WarehouseDef, share: number) =>
    Array.from({ length: slotCount(w) }, (_, i) => (i < slotCount(w) * share ? i % w.items.length : -1));

  it.each(WAREHOUSES.map((w) => [w.id, w] as const))('%s: one pallet for each place taken', (_, w) => {
    const stock = new RackStock(w);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    for (const share of [0, 0.1, 0.5, 1, 0.25, 0]) {
      const slots = slotsOf(w, share);
      stock.show(slots, null, at, far);
      expect(stock.drawn).toBe(slots.filter((v) => v >= 0).length);
      stock.far.forEach((pile, k) => {
        const want = slots.flatMap((v, i) => (v === k ? [slotPosition(w, i)] : []));
        expect(pile.mesh.count).toBe(want.length);
        want.forEach((s, i) => {
          pile.mesh.getMatrixAt(i, m);
          p.setFromMatrixPosition(m);
          expect(p.distanceTo(new THREE.Vector3(s.x, s.y, s.z))).toBeLessThan(1e-5);
          // Pallets are placed, never scaled.
          expect(m.getMaxScaleOnAxis()).toBeCloseTo(1, 9);
        });
      });
    }
    stock.dispose();
  });

  it('shows the pallet on the crane once, and not in its place as well', () => {
    const w = WAREHOUSES[1]!;
    const stock = new RackStock(w);
    const slots = [0, 1, -1, 0];
    stock.show(slots, null, at, far);
    expect(stock.drawn).toBe(3);
    // Being fetched: the server has cleared the place already, or has not yet.
    stock.show([-1, 1, -1, 0], { slot: 0, itemId: 'tape' }, at, far);
    expect(stock.drawn).toBe(3);
    stock.show(slots, { slot: 0, itemId: 'tape' }, at, far);
    expect(stock.drawn).toBe(3);
    // Being stored.
    stock.show(slots, { slot: 2, itemId: 'chain-metal' }, at, far);
    expect(stock.drawn).toBe(4);
    stock.show([0, 1, 3, 0], null, at, far);
    expect(stock.drawn).toBe(4);
    stock.dispose();
  });
});

describe('near and far', () => {
  it('draws every pallet once, wherever the camera goes, in detail only where it is near', () => {
    const w = WAREHOUSES[2]!;
    const slots = Array.from({ length: slotCount(w) }, (_, i) => (i % 2 ? i % w.items.length : -1));
    const want = slots.filter((v) => v >= 0).length;
    for (const detail of [true, false]) {
      const stock = new RackStock(w, detail);
      const near = () => stock.piles.reduce((n, p) => n + p.mesh.count, 0);
      const seen: number[] = [];
      for (const z of [60, 14, 5, 0, -5, -14, 60]) {
        stock.show(slots, null, [0, 0, 0], new THREE.Vector3(0, 2, z));
        expect(stock.drawn).toBe(want);
        seen.push(near());
      }
      expect([seen[0], seen.at(-1)]).toEqual([0, 0]);
      if (detail) expect(seen[3]).toBeGreaterThan(10);
      else expect(Math.max(...seen)).toBe(0);
      stock.dispose();
    }
  });

  it.each(items)('%s: looks the same size from afar, for far fewer triangles', (_, item) => {
    const of = (plain: boolean) => {
      const box = new THREE.Box3();
      let n = 0;
      for (const { geometry: g } of withLod(1, () => unitLoad(item, plain))) {
        g.computeBoundingBox();
        box.union(g.boundingBox!);
        n += g.attributes['position']!.count / 3;
      }
      return { size: box.getSize(new THREE.Vector3()), n };
    };
    const [full, plain] = [of(false), of(true)];
    expect(plain.size.distanceTo(full.size)).toBeLessThan(0.1);
    expect(plain.n).toBeLessThanOrEqual(450);
    expect(plain.n).toBeLessThan(full.n);
  });
});

describe('goods that leave a store', () => {
  it.each(WAREHOUSES.map((w) => [w.id, w.machineId] as const))(
    '%s: two pallets that wait for vehicles are shown in full, on stands of their own',
    (_, id) => {
      const spots = new Stands({}).take(id, outputStands(id), 2 * STAND_CAPACITY);
      expect(spots).toHaveLength(2 * STAND_CAPACITY);
      expect(new Set(spots.map(String)).size).toBe(spots.length);
      const xs = standsOf(id)
        .map((k) => new Stands({}).take(id, [k], 2).reduce((x, p) => x + p[0] / 2, 0))
        .sort((a, b) => a - b);
      for (const [i, x] of xs.entries()) if (i) expect(x - xs[i - 1]!).toBeGreaterThanOrEqual(STAND.width);
      // Vehicles keep off the stands: the extra one is on floor they keep off already.
      const r = standsRect(id);
      expect(xs.at(-1)! - xs[0]! + STAND.width).toBeLessThanOrEqual(r.x1 - r.x0 + 1e-6);
    },
  );
});

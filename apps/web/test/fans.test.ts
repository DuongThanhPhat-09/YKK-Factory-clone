// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BUILDINGS, DEPARTMENTS } from '@twin/shared';
import { describe, expect, it, vi } from 'vitest';
import { bladesOf, CEILING_FAN } from '../src/scene/building/Ambience';
import { ceilingFans } from '../src/scene/building/Shell';

/** Signs and panels are painted as the modules load. Nothing here looks at the paint. */
vi.hoisted(() => {
  const paint: unknown = new Proxy(() => paint, { get: () => paint, set: () => true });
  HTMLCanvasElement.prototype.getContext = (() => paint) as never;
});

const floors = BUILDINGS.flatMap((b) => b.floors.map((f) => ({ b, f })));

describe('Fans in the roof', () => {
  it.each(floors.map(({ b, f }) => [f.id, b, f] as const))(
    'hang clear of racks and trusses on %s',
    (_, b, f) => {
      const fans = ceilingFans(b.width, f.id);
      expect(new Set(fans).size).toBe(2);
      const bays = Math.max(3, Math.round(b.width / 8));
      const step = (b.width - 0.8) / bays;
      for (const x of fans) {
        // Halfway between two trusses, with room for the blades.
        const along = (x + b.width / 2 - 0.4) / step;
        expect(along % 1).toBeCloseTo(0.5);
        expect(CEILING_FAN).toBeLessThan(step / 2 - 0.1);
        for (const { zone, id } of DEPARTMENTS.filter((d) => d.floorId === f.id && d.id.startsWith('WH')))
          expect(x + CEILING_FAN < zone.x0 || x - CEILING_FAN > zone.x1, id).toBe(true);
      }
    },
  );

  it('have blades that lean about their own length, all alike', () => {
    const g = bladesOf(1.9, 5, 0.2, 0.2, 0.15);
    g.computeBoundingBox();
    // Leant about anything else, some stood out of the plane they turn in by 19 cm.
    expect(g.boundingBox!.max.z).toBeLessThan(0.05);
    expect(g.boundingBox!.min.z).toBeGreaterThan(-0.05);
    expect(g.boundingBox!.max.x).toBeCloseTo(1.9, 1);
  });
});

describe('Lines of the process route', () => {
  it('move on by whole dashes, so that nothing jumps when they start again', () => {
    const css = readFileSync(join(import.meta.dirname, '../src/index.css'), 'utf8');
    const [on, off] = /stroke-dasharray: (\d+) (\d+)/.exec(css)!.slice(1).map(Number) as [number, number];
    const moved = Number(/stroke-dashoffset: calc\(var\(--dash-from, 0px\) - (\d+)px\)/.exec(css)![1]);
    expect(moved % (on + off)).toBe(0);
  });
});

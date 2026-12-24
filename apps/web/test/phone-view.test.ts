import { BUILDINGS } from '@twin/shared';
import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { isOverview, TALL, TALL_OVERVIEW } from '../src/scene/camera/views';

/** Where a point of the site is in the picture: -1 to 1 across and up. */
function seen(aspect: number, [x, y, z]: [number, number, number]) {
  const [px, py, pz, tx, ty, tz] = TALL_OVERVIEW;
  const camera = new PerspectiveCamera(38, aspect, 0.5, 900);
  camera.position.set(px, py, pz);
  camera.lookAt(tx, ty, tz);
  camera.updateMatrixWorld();
  return new Vector3(x, y, z).project(camera);
}

describe('the whole site on a phone', () => {
  it.each([
    ['390 x 844', 390 / 740],
    ['360 x 800', 360 / 696],
    ['412 x 915', 412 / 811],
  ])('shows every building whole at %s', (_, aspect) => {
    expect(aspect).toBeLessThan(TALL);
    for (const b of BUILDINGS)
      for (const sx of [-0.5, 0.5])
        for (const sz of [-0.5, 0.5])
          for (const y of [0, b.floorHeight * b.floors.length]) {
            const p = seen(aspect, [b.position[0] + sx * b.width, y, b.position[1] + sz * b.depth]);
            expect(Math.abs(p.x)).toBeLessThan(1);
            expect(Math.abs(p.y)).toBeLessThan(1);
          }
  });

  it('is only for the view of the whole site', () => {
    const none = { machineId: null, focusId: null, entered: null, preset: 'overview' };
    const s = none as unknown as Parameters<typeof isOverview>[0];
    expect(isOverview(s)).toBe(true);
    expect(isOverview({ ...s, entered: 'F1' })).toBe(false);
    expect(isOverview({ ...s, preset: 'top' })).toBe(false);
  });
});

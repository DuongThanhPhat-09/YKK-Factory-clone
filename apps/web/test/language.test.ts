import {
  ACTIVITY_NAME,
  BUILDINGS,
  DEFAULT_ROUTES,
  DEPARTMENTS,
  DISCLAIMER,
  DOORS,
  INDEPENDENCE_NOTICE,
  MACHINES,
  MATERIALS,
  processNodeById,
  PRODUCTS,
  PROFILES,
  WAREHOUSES,
} from '@twin/shared';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOOR_STATUS, STATUS } from '../src/components/ui';
import { translate } from '../src/i18n';
import { VI } from '../src/i18n/vi';
import { TOUR_STOPS } from '../src/scene/camera/tour';
import { PHASE_LABEL } from '../src/scene/machines/phases';
import { PAGES } from '../src/show/Nav';
import { PRODUCT_OPTIONS } from '../src/show/products';
import { WHAT } from '../src/show/words';

const SRC = join(import.meta.dirname, '../src');
const files = (readdirSync(SRC, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f));
/** Every text in quotes inside a call of t( ), also the ones it chooses between. */
const said = files.flatMap((f) => {
  const code = readFileSync(join(SRC, f), 'utf8');
  return [...code.matchAll(/\b(?:t|say)\(/g)].flatMap((m) => {
    let depth = 1;
    let i = m.index + m[0].length;
    const from = i;
    for (; depth > 0 && i < code.length; i++) depth += code[i] === '(' ? 1 : code[i] === ')' ? -1 : 0;
    return [...code.slice(from, i).matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((x) => x[1]!);
  });
});
/** Codes and names of places that are compared with rather than said. */
const NOT_TEXT = /^[A-Z_]+$|^[a-z]+$/;
const missing = (texts: readonly string[]) =>
  [...new Set(texts)].filter((x) => translate('vi', x) === x && VI[x] === undefined);

describe('Vietnamese', () => {
  it('has every text of the interface', () => {
    expect(said.length).toBeGreaterThan(100);
    expect(missing(said.filter((x) => !NOT_TEXT.test(x) && /[a-z]/i.test(x)))).toEqual([]);
  });

  it('has every name in the factory', () => {
    const names = [
      ...BUILDINGS.flatMap((b) => [b.name, b.focus, ...b.floors.map((f) => f.name)]),
      ...DEPARTMENTS.flatMap((d) => [d.name, d.short, d.unit]),
      ...MACHINES.map((m) => m.name),
      ...Object.values(PROFILES).map((p) => p.label),
      ...MATERIALS.map((m) => m.name),
      ...WAREHOUSES.flatMap((w) => [w.name, ...w.items.map((i) => i.name)]),
      ...DOORS.flatMap((d) => [d.name, d.connects]),
      ...PRODUCTS.map((p) => p.name),
      ...DEFAULT_ROUTES.flatMap((r) => [r.name, r.disclaimer, ...r.streams.map((s) => s.name)]),
      ...[...processNodeById.values()].map((n) => n.label),
    ];
    expect(missing(names)).toEqual([]);
  });

  it('has every state, activity and description', () => {
    const words = [
      ...Object.values(STATUS).map((s) => s.label),
      ...Object.values(DOOR_STATUS).map((s) => s.label),
      ...Object.values(PHASE_LABEL),
      ...Object.values(ACTIVITY_NAME),
      ...Object.values(WHAT),
      ...TOUR_STOPS,
      ...PAGES.map((p) => p.label),
      ...PRODUCT_OPTIONS.map((p) => p.label),
      'Waiting to cross',
      DISCLAIMER,
      INDEPENDENCE_NOTICE,
    ];
    expect(missing(words)).toEqual([]);
  });

  it('keeps every value that is filled in', () => {
    const values = (x: string) => [...x.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();
    for (const [en, vi] of Object.entries(VI)) expect(values(vi), en).toEqual(values(en));
  });

  it('numbers machines and fills in values', () => {
    expect(translate('vi', 'Weaving Machine 03')).toBe('Máy dệt 03');
    expect(translate('vi', '{n} trucks', { n: 2 })).toBe('2 xe tải');
    expect(translate('en', '{n} trucks', { n: 2 })).toBe('2 trucks');
    expect(translate('vi', 'Something new')).toBe('Something new');
  });
});

/**
 * Conceptual process graph: stages connected through finite buffers, plus three automated warehouses.
 * Everything here is an illustrative assumption. Quantities are per simulated minute.
 */
import type { ProductRouteDto } from './types';

export type ProductId = 'coil' | 'plastic' | 'metal';
export const PRODUCTS: { id: ProductId; name: string; color: string; mix: number }[] = [
  { id: 'coil', name: 'Coil Zipper', color: '#338ced', mix: 0.5 },
  { id: 'plastic', name: 'Plastic Zipper', color: '#00a888', mix: 0.28 },
  { id: 'metal', name: 'Metal Zipper', color: '#e76624', mix: 0.22 },
];

/** Base customer demand, zippers per simulated minute. */
export const BASE_DEMAND = 280;

export interface BufferDef {
  id: string;
  name: string;
  unit: string;
  capacity: number;
  initial: number;
}

const buf = (
  id: string,
  name: string,
  unit: string,
  capacity: number,
  initial = capacity * 0.45,
): BufferDef => ({
  id,
  name,
  unit,
  capacity,
  initial,
});

export const BUFFERS: BufferDef[] = [
  // line-side raw material
  buf('yarn-line', 'Yarn (line side)', 'kg', 180, 120),
  buf('zinc-line', 'Slider alloy (line side)', 'kg', 130, 90),
  buf('mono-line', 'Monofilament (line side)', 'kg', 80, 50),
  buf('pom-line', 'Molding pellets (line side)', 'kg', 80, 50),
  buf('wire-line', 'Metal wire (line side)', 'kg', 150, 90),
  // weaving / dyeing
  buf('yarn-ready', 'Prepared yarn', 'kg', 60),
  buf('greige', 'Woven tape', 'm', 2600),
  buf('greige-rolled', 'Collected tape', 'm', 2600),
  buf('greige-ok', 'Inspected tape', 'm', 3000),
  buf('dyed', 'Dyed tape', 'm', 2600),
  buf('dried', 'Dried tape', 'm', 2400),
  buf('tape-out', 'Finished tape (to storage)', 'm', 3600, 800),
  buf('tape-line', 'Finished tape (line side)', 'm', 8000, 4800),
  // slider
  buf('sld-feed', 'Prepared slider alloy', 'kg', 16),
  buf('sld-parts', 'Slider components', 'pcs', 5400),
  buf('sld-surfaced', 'Surface-processed components', 'pcs', 5400),
  buf('sld-asm', 'Assembled sliders', 'pcs', 5400),
  buf('sld-ok', 'Inspected sliders', 'pcs', 5400),
  buf('sld-out', 'Sorted sliders (to storage)', 'pcs', 4500, 600),
  buf('sld-line', 'Sliders (line side)', 'pcs', 9000, 6000),
  // coil
  buf('col-elem', 'Coil elements', 'm', 640),
  buf('col-wip', 'Coil chain (uninspected)', 'm', 640),
  buf('col-out', 'Coil chain (to storage)', 'm', 900, 150),
  buf('col-line', 'Coil chain (line side)', 'm', 1100, 800),
  // plastic
  buf('pom-ready', 'Dried pellets', 'kg', 12),
  buf('vis-wip1', 'Molded stringer', 'm', 420),
  buf('vis-wip2', 'Plastic chain (uninspected)', 'm', 420),
  buf('vis-out', 'Plastic chain (to storage)', 'm', 600, 100),
  buf('vis-line', 'Plastic chain (line side)', 'm', 700, 500),
  // metal
  buf('met-elem', 'Metal elements', 'm', 360),
  buf('met-wip', 'Metal chain (uninspected)', 'm', 360),
  buf('met-out', 'Metal chain (to storage)', 'm', 600, 100),
  buf('met-line', 'Metal chain (line side)', 'm', 700, 500),
  // packing
  ...PRODUCTS.flatMap((p) => [
    buf(`zip-${p.id}`, `${p.name}s`, 'pcs', 6400 * p.mix),
    buf(`srt-${p.id}`, `Sorted ${p.name.toLowerCase()}s`, 'pcs', 6400 * p.mix),
    buf(`pck-${p.id}`, `Packed ${p.name.toLowerCase()}s`, 'pcs', 6400 * p.mix),
    buf(`fg-${p.id}`, `${p.name}s (to shipping)`, 'pcs', 3600, 300),
  ]),
];

export const bufferById: ReadonlyMap<string, BufferDef> = new Map(BUFFERS.map((b) => [b.id, b]));

export interface Recipe {
  productId?: ProductId;
  weight: number;
  inputs: { buffer: string; perUnit: number }[];
  output: string;
}

export interface StageDef {
  id: string;
  name: string;
  recipes: Recipe[];
}

const one = (id: string, name: string, inputs: [string, number][], output: string): StageDef => ({
  id,
  name,
  recipes: [{ weight: 1, inputs: inputs.map(([buffer, perUnit]) => ({ buffer, perUnit })), output }],
});

const perProduct = (
  id: string,
  name: string,
  make: (p: ProductId) => Omit<Recipe, 'weight' | 'productId'>,
): StageDef => ({
  id,
  name,
  recipes: PRODUCTS.map((p) => ({ productId: p.id, weight: p.mix, ...make(p.id) })),
});

const CHAIN_BUFFER: Record<ProductId, string> = { coil: 'col-line', plastic: 'vis-line', metal: 'met-line' };
/** Metres of chain per zipper (illustrative). */
export const CHAIN_PER_ZIPPER = 0.25;

/** Listed downstream -> upstream, the order in which the engine pulls material. */
export const STAGES: StageDef[] = [
  perProduct('pck-label', 'Labeling', (p) => ({
    inputs: [{ buffer: `pck-${p}`, perUnit: 1 }],
    output: `fg-${p}`,
  })),
  perProduct('pck-pack', 'Packing', (p) => ({
    inputs: [{ buffer: `srt-${p}`, perUnit: 1 }],
    output: `pck-${p}`,
  })),
  perProduct('pck-sort', 'Product Sorting', (p) => ({
    inputs: [{ buffer: `zip-${p}`, perUnit: 1 }],
    output: `srt-${p}`,
  })),
  perProduct('pck-finish', 'Final Assembly & Finishing', (p) => ({
    inputs: [
      { buffer: CHAIN_BUFFER[p], perUnit: CHAIN_PER_ZIPPER },
      { buffer: 'sld-line', perUnit: 1 },
    ],
    output: `zip-${p}`,
  })),
  one('col-insp', 'Coil Chain Inspection', [['col-wip', 1]], 'col-out'),
  one('vis-insp', 'Plastic Chain Inspection', [['vis-wip2', 1]], 'vis-out'),
  one('met-insp', 'Metal Chain Inspection', [['met-wip', 1]], 'met-out'),
  one('vis-chain', 'Plastic Chain Processing', [['vis-wip1', 1]], 'vis-wip2'),
  one(
    'col-chain',
    'Coil Chain Assembly',
    [
      ['col-elem', 1],
      ['tape-line', 2],
    ],
    'col-wip',
  ),
  one(
    'vis-mold',
    'Element Molding',
    [
      ['pom-ready', 0.02],
      ['tape-line', 2],
    ],
    'vis-wip1',
  ),
  one(
    'met-chain',
    'Metal Chain Assembly',
    [
      ['met-elem', 1],
      ['tape-line', 2],
    ],
    'met-wip',
  ),
  one('col-form', 'Coil Forming', [['mono-line', 0.012]], 'col-elem'),
  one('met-elem', 'Metal Element Processing', [['wire-line', 0.06]], 'met-elem'),
  one('vis-feed', 'Pellet Feeding', [['pom-line', 1]], 'pom-ready'),
  one('sld-sort', 'Slider Sorting', [['sld-ok', 1]], 'sld-out'),
  one('sld-insp', 'Slider Inspection', [['sld-asm', 1]], 'sld-ok'),
  one('sld-assy', 'Slider Assembly', [['sld-surfaced', 1]], 'sld-asm'),
  one('sld-surf', 'Surface Processing', [['sld-parts', 1]], 'sld-surfaced'),
  one('sld-form', 'Component Forming', [['sld-feed', 0.0022]], 'sld-parts'),
  one('sld-prep', 'Material Preparation', [['zinc-line', 1]], 'sld-feed'),
  one('dye-insp', 'Dyed Tape Inspection', [['dried', 1]], 'tape-out'),
  one('dye-dry', 'Drying', [['dyed', 1]], 'dried'),
  one('dye-dye', 'Dyeing', [['greige-ok', 1]], 'dyed'),
  one('wvg-insp', 'Tape Inspection', [['greige-rolled', 1]], 'greige-ok'),
  one('wvg-collect', 'Tape Collection', [['greige', 1]], 'greige-rolled'),
  one('wvg-weave', 'Weaving', [['yarn-ready', 0.02]], 'greige'),
  one('wvg-yarn', 'Yarn Supply', [['yarn-line', 1]], 'yarn-ready'),
];

export const stageById: ReadonlyMap<string, StageDef> = new Map(STAGES.map((s) => [s.id, s]));

/** Stages competing for the shared tape buffer. The engine rotates their order each tick. */
export const SHARED_TAPE_STAGES = ['col-chain', 'vis-mold', 'met-chain'];

export interface WarehouseItemDef {
  id: string;
  name: string;
  unit: string;
  color: string;
  palletQty: number;
  maxPallets: number;
  initialPallets: number;
  source:
    | { kind: 'supplier'; reorderAt: number; orderUpTo: number; leadMin: number }
    | { kind: 'buffer'; buffer: string };
  sink: { kind: 'buffer'; buffer: string; reorderPoint: number } | { kind: 'shipping'; productId: ProductId };
}

export interface WarehouseDef {
  id: 'WH1' | 'WH2' | 'WH3';
  name: string;
  machineId: string;
  bays: number;
  levels: number;
  /** Minutes per crane movement. */
  cycleMin: number;
  items: WarehouseItemDef[];
}

const raw = (
  id: string,
  name: string,
  color: string,
  buffer: string,
  palletQty: number,
  reorderPoint: number,
  maxPallets: number,
  reorderAt: number,
  orderUpTo: number,
): WarehouseItemDef => ({
  id,
  name,
  unit: 'kg',
  color,
  palletQty,
  maxPallets,
  initialPallets: Math.round((reorderAt + orderUpTo) / 2),
  source: { kind: 'supplier', reorderAt, orderUpTo, leadMin: 60 },
  sink: { kind: 'buffer', buffer, reorderPoint },
});

const wip = (
  id: string,
  name: string,
  unit: string,
  color: string,
  from: string,
  to: string,
  palletQty: number,
  reorderPoint: number,
  maxPallets: number,
  initialPallets: number,
): WarehouseItemDef => ({
  id,
  name,
  unit,
  color,
  palletQty,
  maxPallets,
  initialPallets,
  source: { kind: 'buffer', buffer: from },
  sink: { kind: 'buffer', buffer: to, reorderPoint },
});

const fg = (
  p: ProductId,
  palletQty: number,
  maxPallets: number,
  initialPallets: number,
): WarehouseItemDef => {
  const product = PRODUCTS.find((x) => x.id === p)!;
  return {
    id: `fg-${p}`,
    name: `${product.name}s`,
    unit: 'pcs',
    color: product.color,
    palletQty,
    maxPallets,
    initialPallets,
    source: { kind: 'buffer', buffer: `fg-${p}` },
    sink: { kind: 'shipping', productId: p },
  };
};

/** Demonstration capacities. Edit freely: they are not real warehouse specifications. */
export const WAREHOUSES: WarehouseDef[] = [
  {
    id: 'WH1',
    name: 'Automated Warehouse (Factory 1)',
    machineId: 'ASRS-01',
    bays: 12,
    levels: 5,
    cycleMin: 1,
    items: [
      raw('raw-yarn', 'Yarn', '#d9c9a3', 'yarn-line', 80, 90, 24, 10, 20),
      raw('raw-mono', 'Monofilament', '#6fb7c9', 'mono-line', 30, 25, 16, 6, 14),
      raw('raw-pom', 'Molding pellets', '#b8c4d6', 'pom-line', 30, 25, 16, 6, 14),
      raw('raw-wire', 'Metal wire', '#c08a4e', 'wire-line', 50, 50, 18, 8, 16),
      raw('raw-zinc', 'Slider alloy', '#8d99a8', 'zinc-line', 50, 45, 18, 8, 16),
      wip('slider', 'Finished sliders', 'pcs', '#e3b341', 'sld-out', 'sld-line', 1500, 6500, 14, 8),
    ],
  },
  {
    id: 'WH2',
    name: 'Tape & Chain Storage (Factory 2)',
    machineId: 'ASRS-02',
    bays: 10,
    levels: 4,
    cycleMin: 0.75,
    items: [
      wip('tape', 'Finished tape', 'm', '#e24d8b', 'tape-out', 'tape-line', 1200, 5400, 18, 10),
      wip('chain-coil', 'Coil chain', 'm', '#338ced', 'col-out', 'col-line', 300, 750, 14, 8),
      wip('chain-plastic', 'Plastic chain', 'm', '#00a888', 'vis-out', 'vis-line', 200, 420, 11, 6),
      wip('chain-metal', 'Metal chain', 'm', '#e76624', 'met-out', 'met-line', 200, 420, 11, 6),
    ],
  },
  {
    id: 'WH3',
    name: 'Shipping Warehouse (Factory 3)',
    machineId: 'ASRS-03',
    bays: 12,
    levels: 5,
    cycleMin: 1,
    items: [fg('coil', 1200, 40, 18), fg('plastic', 800, 32, 15), fg('metal', 800, 32, 15)],
  },
];

export const warehouseById: ReadonlyMap<string, WarehouseDef> = new Map(WAREHOUSES.map((x) => [x.id, x]));
export const slotCount = (x: WarehouseDef): number => x.bays * x.levels * 2;

export interface ProcessNode {
  id: string;
  label: string;
  /** Department shown when the node is opened in 3D. */
  departmentId: string;
  /** Stage whose machines represent the node, if any. */
  stageId?: string;
  bufferId?: string;
}

export const PROCESS_NODES: ProcessNode[] = [
  { id: 'yarn', label: 'Yarn', departmentId: 'WH1', bufferId: 'yarn-line' },
  { id: 'weaving', label: 'Weaving', departmentId: 'WVG', stageId: 'wvg-weave' },
  { id: 'dyeing', label: 'Dyeing', departmentId: 'DYE', stageId: 'dye-dye' },
  { id: 'drying', label: 'Drying', departmentId: 'DYE', stageId: 'dye-dry' },
  { id: 'tape', label: 'Tape Preparation', departmentId: 'DYE', stageId: 'dye-insp' },
  { id: 'mono', label: 'Monofilament', departmentId: 'WH1', bufferId: 'mono-line' },
  { id: 'coil-form', label: 'Coil Forming', departmentId: 'COL1', stageId: 'col-form' },
  { id: 'coil-chain', label: 'Coil Chain', departmentId: 'COL1', stageId: 'col-chain' },
  { id: 'pellets', label: 'Plastic Pellets', departmentId: 'WH1', bufferId: 'pom-line' },
  { id: 'vis-feed', label: 'Pellet Feeding', departmentId: 'VIS', stageId: 'vis-feed' },
  { id: 'vis-mold', label: 'Element Molding', departmentId: 'VIS', stageId: 'vis-mold' },
  { id: 'vis-chain', label: 'Plastic Chain', departmentId: 'VIS', stageId: 'vis-chain' },
  { id: 'wire', label: 'Metal Wire', departmentId: 'WH1', bufferId: 'wire-line' },
  { id: 'met-elem', label: 'Metal Elements', departmentId: 'MET', stageId: 'met-elem' },
  { id: 'met-chain', label: 'Metal Chain', departmentId: 'MET', stageId: 'met-chain' },
  { id: 'alloy', label: 'Slider Alloy', departmentId: 'WH1', bufferId: 'zinc-line' },
  { id: 'sld-form', label: 'Slider Forming', departmentId: 'SLD', stageId: 'sld-form' },
  { id: 'sld-surf', label: 'Surface Process', departmentId: 'SLD', stageId: 'sld-surf' },
  { id: 'sld-assy', label: 'Slider Assembly', departmentId: 'SLD', stageId: 'sld-assy' },
  { id: 'finishing', label: 'Final Assembly', departmentId: 'PCK', stageId: 'pck-finish' },
  { id: 'inspection', label: 'Inspect & Sort', departmentId: 'PCK', stageId: 'pck-sort' },
  { id: 'packing', label: 'Packing', departmentId: 'PCK', stageId: 'pck-pack' },
  { id: 'warehouse', label: 'Warehouse', departmentId: 'WH3' },
  { id: 'shipping', label: 'Shipping', departmentId: 'WH3' },
];
export const processNodeById: ReadonlyMap<string, ProcessNode> = new Map(PROCESS_NODES.map((n) => [n.id, n]));

const ROUTE_NOTE =
  'Conceptual route. Real manufacturing sequences differ by product and are not represented here.';
const TAPE = ['yarn', 'weaving', 'dyeing', 'drying', 'tape'];
const SLIDER = ['alloy', 'sld-form', 'sld-surf', 'sld-assy'];
const TAIL = ['finishing', 'inspection', 'packing', 'warehouse', 'shipping'];

const route = (p: ProductId, chain: string[]): ProductRouteDto => {
  const product = PRODUCTS.find((x) => x.id === p)!;
  return {
    id: p,
    name: product.name,
    color: product.color,
    disclaimer: ROUTE_NOTE,
    isCustom: false,
    tail: [...TAIL],
    streams: [
      { name: 'Tape', steps: [...TAPE] },
      { name: 'Chain', steps: chain },
      { name: 'Slider', steps: [...SLIDER] },
    ],
  };
};

export const DEFAULT_ROUTES: ProductRouteDto[] = [
  route('coil', ['mono', 'coil-form', 'coil-chain']),
  route('plastic', ['pellets', 'vis-feed', 'vis-mold', 'vis-chain']),
  route('metal', ['wire', 'met-elem', 'met-chain']),
];

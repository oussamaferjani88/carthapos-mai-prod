import { describe, expect, it } from 'vitest';

import type { Placement } from '../contract/layoutDocument';
import { designPages } from '../designs/applyDesign';
import { DESIGNS } from '../designs/registry';
import { PAGE_CATALOG } from '../templates/pageCatalog';
import { WIDGET_DEFINITIONS, widgetDefinition } from '../widgets/registry';
import {
  edgesFor,
  familyOf,
  insertCard,
  moveCard,
  ONE_SCREEN_ROWS,
  removeCard,
  resizeCard,
  widthChoices,
  type SectionContext,
} from './sections';

type Cards = Record<string, readonly [type: string, x: number, y: number, w: number, h: number]>;

function layout(cards: Cards): { boxes: Placement[]; ctx: SectionContext } {
  return {
    boxes: Object.entries(cards).map(([instanceId, [, x, y, w, h]]) => ({ instanceId, x, y, w, h })),
    ctx: { columns: 12, typeOf: (id) => cards[id]?.[0] },
  };
}

const at = (boxes: readonly Placement[] | null, id: string) => {
  const box = boxes?.find((entry) => entry.instanceId === id);
  return box ? [box.x, box.y, box.w, box.h] : null;
};
const centre = (box: Placement) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
const area = (boxes: readonly Placement[]) => boxes.reduce((sum, box) => sum + box.w * box.h, 0);
const end = (boxes: readonly Placement[]) => Math.max(0, ...boxes.map((box) => box.y + box.h));
const top = (boxes: readonly Placement[]) => Math.min(...boxes.map((box) => box.y));
/** Cells inside the page's outline that no card covers. */
const holes = (boxes: readonly Placement[]) => boxes.length === 0 ? 0 : 12 * (end(boxes) - top(boxes)) - area(boxes);

function problemsOf(before: readonly Placement[], after: readonly Placement[], typeOf: (id: string) => string | undefined): string[] {
  const problems: string[] = [];
  for (const [index, a] of after.entries()) {
    if (a.x < 0 || a.y < 0 || a.x + a.w > 12 || a.w < 1 || a.h < 1) problems.push(`${a.instanceId} outside`);
    for (const b of after.slice(index + 1)) {
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) {
        problems.push(`${a.instanceId} overlaps ${b.instanceId}`);
      }
    }
    const old = before.find((entry) => entry.instanceId === a.instanceId);
    const min = widgetDefinition(typeOf(a.instanceId) ?? '')?.minSize ?? { w: 1, h: 1 };
    if (a.w < Math.min(min.w, old?.w ?? min.w) || a.h < Math.min(min.h, old?.h ?? min.h)) {
      problems.push(`${a.instanceId} crushed to ${a.w}x${a.h}`);
    }
  }
  if (holes(before) === 0 && holes(after) !== 0) problems.push(`left ${holes(after)} empty cells`);
  return problems;
}

const DASHBOARD: Cards = {
  hello: ['greeting-header', 0, 0, 12, 2],
  a: ['kpi-tile', 0, 2, 3, 4],
  b: ['kpi-tile', 3, 2, 3, 4],
  c: ['kpi-tile', 6, 2, 3, 4],
  d: ['kpi-tile', 9, 2, 3, 4],
  chart: ['revenue-panel', 0, 6, 8, 9],
  list: ['ranked-list', 0, 15, 8, 7],
  stock: ['key-value-card', 8, 6, 4, 8],
  till: ['key-value-card', 8, 14, 4, 8],
};
const SALES: Cards = {
  search: ['search-barcode', 0, 0, 8, 3],
  families: ['category-bar', 0, 3, 8, 3],
  products: ['product-grid', 0, 6, 8, 16],
  cart: ['cart', 8, 0, 4, 22],
};

describe('moving a card', () => {
  const { boxes, ctx } = layout(DASHBOARD);
  const over = (id: string) => centre(boxes.find((box) => box.instanceId === id)!);

  it('figures slide along their line', () => {
    const next = moveCard(boxes, 'a', over('c'), ctx);
    expect(['b', 'c', 'a', 'd'].map((id) => at(next, id)![0])).toEqual([0, 3, 6, 9]);
  });

  it('a figure never goes among the cards', () => {
    expect(moveCard(boxes, 'b', over('list'), ctx)).toBeNull();
    expect(moveCard(boxes, 'list', over('b'), ctx)).toBeNull();
  });

  it('a card keeps its height when it changes order in its column', () => {
    const next = moveCard(boxes, 'list', over('chart'), ctx);
    expect(at(next, 'list')).toEqual([0, 6, 8, 7]);
    expect(at(next, 'chart')).toEqual([0, 13, 8, 9]);
  });

  it('cards of two columns trade places', () => {
    const next = moveCard(boxes, 'list', over('till'), ctx);
    expect(at(next, 'list')).toEqual([8, 14, 4, 8]);
    expect(at(next, 'till')).toEqual([0, 15, 8, 7]);
  });

  it('the ticket and the products change sides, and nothing else of the sale screen mixes', () => {
    const sales = layout(SALES);
    const expected = { cart: [0, 0, 4, 22], products: [4, 6, 8, 16], search: [4, 0, 8, 3] };
    for (const [id, target] of [['cart', { x: 2, y: 12 }], ['products', { x: 10, y: 12 }]] as const) {
      const next = moveCard(sales.boxes, id, target, sales.ctx);
      for (const [card, box] of Object.entries(expected)) expect(at(next, card), `${id}: ${card}`).toEqual(box);
    }
    expect(moveCard(sales.boxes, 'families', { x: 10, y: 12 }, sales.ctx)).toBeNull();
    const below = moveCard(sales.boxes, 'search', { x: 2, y: 5 }, sales.ctx);
    expect([at(below, 'families'), at(below, 'search')]).toEqual([[0, 0, 8, 3], [0, 3, 8, 3]]);
  });

  it('a locked card stays put', () => {
    const locked = boxes.map((box) => (box.instanceId === 'b' ? { ...box, locked: true } : box));
    expect(moveCard(locked, 'a', over('c'), ctx)).toBeNull();
    expect(moveCard(locked, 'c', over('d'), ctx)).not.toBeNull();
  });
});

describe('resizing a card', () => {
  const { boxes, ctx } = layout(DASHBOARD);

  it('takes the width from its neighbour and stops at that neighbour\'s minimum', () => {
    const next = resizeCard(boxes, 'a', { w: 6, edge: { x: 'e' } }, ctx);
    expect(['a', 'b', 'c', 'd'].map((id) => at(next, id)![2])).toEqual([6, 2, 2, 2]);
  });

  it('a figure picked larger than its line allows moves the figures onto even lines', () => {
    const six = layout({ ...Object.fromEntries('abcdef'.split('').map((id, i) => [id, ['kpi-tile', i * 2, 0, 2, 4]])), list: ['ranked-list', 0, 4, 12, 18] } as Cards);
    const next = resizeCard(six.boxes, 'a', { w: 4 }, six.ctx)!;
    expect(at(next, 'a')).toEqual([0, 0, 4, 4]);
    expect(holes(next)).toBe(0);
    expect(end(next)).toBe(ONE_SCREEN_ROWS);
  });

  it('full width gives the card a band of its own; narrower brings the next card beside it', () => {
    const pair = layout({ chart: ['revenue-panel', 0, 0, 8, 12], list: ['ranked-list', 8, 0, 4, 12] });
    const full = resizeCard(pair.boxes, 'chart', { w: 12 }, pair.ctx)!;
    expect([at(full, 'chart')![2], at(full, 'list')![2]]).toEqual([12, 12]);
    const half = resizeCard(full, 'chart', { w: 6 }, pair.ctx)!;
    expect([at(half, 'chart')!.slice(0, 3), at(half, 'list')!.slice(0, 3)]).toEqual([[0, 0, 6], [6, 0, 6]]);
  });

  it('pulling the bottom takes the height from the card below on a page shown whole', () => {
    const next = resizeCard(boxes, 'chart', { h: 11, edge: { y: 's' } }, ctx);
    expect([at(next, 'chart'), at(next, 'list')]).toEqual([[0, 6, 8, 11], [0, 17, 8, 5]]);
  });

  it('on the sale screen the ticket widens into the products', () => {
    const sales = layout(SALES);
    const next = resizeCard(sales.boxes, 'cart', { w: 5, edge: { x: 'w' } }, sales.ctx);
    expect([at(next, 'cart'), at(next, 'products'), at(next, 'search')]).toEqual([[7, 0, 5, 22], [0, 6, 7, 16], [0, 0, 7, 3]]);
  });

  it('only offers the borders and the sizes that do something', () => {
    expect(edgesFor(boxes, 'a', ctx)).toEqual(['e', 's']);
    expect(edgesFor(boxes, 'till', ctx)).toEqual(['w', 'n']);
    expect(widthChoices(boxes, 'a', ctx)).toEqual([2, 3, 4, 5, 6]);
  });
});

describe('adding and removing', () => {
  it('the neighbours fill the place of a removed card', () => {
    const { boxes, ctx } = layout(DASHBOARD);
    for (const id of ['a', 'chart', 'stock', 'till', 'list', 'hello']) {
      const next = removeCard(boxes, id, ctx);
      expect([id, holes(next), end(next) - top(next)]).toEqual([id, 0, 22]);
    }
  });

  it('a new figure joins the figures; a sale tool goes under the products', () => {
    const { boxes, ctx } = layout(DASHBOARD);
    const next = insertCard(boxes, { id: 'new', type: 'kpi-tile', w: 3, h: 6 }, null, ctx);
    expect(at(next, 'new')![1]).toBe(2);
    expect(holes(next)).toBe(0);
    const sales = layout(SALES);
    const tools = insertCard(sales.boxes, { id: 'tools', type: 'quick-actions', w: 4, h: 10 }, null, sales.ctx);
    expect(at(tools, 'products')![3]! + at(tools, 'tools')![3]!).toBe(16);
    expect(at(tools, 'cart')).toEqual([8, 0, 4, 22]);
  });

  it('the first card of an empty page', () => {
    const ctx: SectionContext = { columns: 12, typeOf: () => undefined };
    expect(at(insertCard([], { id: 'x', type: 'ranked-list', w: 8, h: 10 }, null, ctx), 'x')).toEqual([0, 0, 12, 10]);
  });
});

/** Every page of every model: whatever an owner does, the page stays tidy. */
const pages = new Map<string, { boxes: readonly Placement[]; ctx: SectionContext }>();
for (const source of [
  ...DESIGNS.flatMap((design) => designPages(design).map((page) => [design.id, page] as const)),
  ...PAGE_CATALOG.map((entry) => ['catalogue', entry.build()] as const),
]) {
  const [owner, page] = source;
  const types = new Map(page.instances.map((instance) => [instance.instanceId, instance.type]));
  pages.set(`${owner}/${page.pageId}`, {
    boxes: page.placements.desktop,
    ctx: { columns: 12, typeOf: (id) => types.get(id) },
  });
}

describe.each([...pages])('%s stays tidy', (_name, { boxes, ctx }) => {
  it('whatever card is moved, resized, removed or added', () => {
    const failures: string[] = [];
    const check = (what: string, after: readonly Placement[] | null, typeOf = ctx.typeOf) => {
      if (!after) return;
      for (const problem of problemsOf(boxes, after, typeOf)) failures.push(`${what}: ${problem}`);
    };
    for (const box of boxes) {
      const id = box.instanceId;
      const name = `${ctx.typeOf(id)}`;
      expect(moveCard(boxes, id, centre(box), ctx)).toEqual(boxes);
      for (const other of boxes) check(`move ${name} over ${ctx.typeOf(other.instanceId)}`, moveCard(boxes, id, centre(other), ctx));
      for (let w = 1; w <= 12; w += 1) {
        check(`${name} width ${w}`, resizeCard(boxes, id, { w }, ctx));
        for (const x of ['e', 'w'] as const) check(`${name} pull ${x} to ${w}`, resizeCard(boxes, id, { w, edge: { x } }, ctx));
      }
      for (const dh of [-6, -3, -1, 1, 3, 6]) {
        check(`${name} height ${dh}`, resizeCard(boxes, id, { h: box.h + dh }, ctx));
        for (const y of ['s', 'n'] as const) check(`${name} pull ${y} by ${dh}`, resizeCard(boxes, id, { h: box.h + dh, edge: { y } }, ctx));
      }
      check(`remove ${name}`, removeCard(boxes, id, ctx));
    }
    for (const definition of WIDGET_DEFINITIONS) {
      if (familyOf(definition.type) === 'header') continue;
      const card = { id: 'new', type: definition.type, ...definition.defaultSize };
      const typeOf = (id: string) => (id === 'new' ? definition.type : ctx.typeOf(id));
      for (const box of boxes) {
        check(`drop ${card.type} on ${ctx.typeOf(box.instanceId)}`, insertCard(boxes, card, { x: box.x + 0.5, y: box.y + box.h / 2 }, ctx), typeOf);
        check(`drop ${card.type} under ${ctx.typeOf(box.instanceId)}`, insertCard(boxes, card, { x: box.x + box.w / 2, y: box.y + box.h - 0.2 }, ctx), typeOf);
      }
    }
    if (failures.length > 0) throw new Error(failures.slice(0, 12).join(' / '));
  });
});

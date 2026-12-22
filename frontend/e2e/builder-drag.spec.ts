import { expect, test, type Page } from '@playwright/test';

import { openBuilderOnRealRoute, placementOf, realPaletteDrop, waitForStableCanvas } from '../e2e-builder/realRoute';

/**
 * Moving and resizing cards with the REAL mouse and REAL touch events, on the REAL
 * /pos-generator route. The rules an owner was promised:
 *
 *   - a card changes place with the others of its own section, which slide aside;
 *   - it never leaves its section, and cards never overlap nor leave the page;
 *   - a resize changes the size and its neighbours adjust;
 *   - one undo brings everything back.
 */

type Rect = { id: string; x: number; y: number; w: number; h: number };
type Point = { x: number; y: number };
type Gesture = (page: Page, from: Point, to: Point) => Promise<void>;

const boxes = (page: Page): Promise<Rect[]> =>
  page.locator('[data-pb-canvas="edit"] [data-testid^="canvas-box-"]').evaluateAll((nodes) =>
    nodes.map((node) => {
      const r = node.getBoundingClientRect();
      return { id: (node as HTMLElement).dataset.testid!, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    }),
  );

/** The boxes once nothing slides any more. */
async function settled(page: Page): Promise<Rect[]> {
  let last = '';
  await expect
    .poll(async () => {
      const now = JSON.stringify(await boxes(page));
      const same = now === last;
      last = now;
      return same;
    })
    .toBe(true);
  return JSON.parse(last) as Rect[];
}

const byId = (rects: readonly Rect[], id: string) => rects.find((rect) => rect.id === id)!;
const centre = (rect: Rect): Point => ({ x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 });

function expectTidy(rects: readonly Rect[]) {
  for (const [index, a] of rects.entries()) {
    for (const b of rects.slice(index + 1)) {
      const apart = a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1 || a.y + a.h <= b.y + 1 || b.y + b.h <= a.y + 1;
      expect(apart, `${a.id} and ${b.id} overlap`).toBe(true);
    }
  }
}

const mouse: Gesture = async (page, from, to) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 14 });
  await page.mouse.up();
};

const finger: Gesture = async (page, from, to) => {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', point?: Point) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [{ ...point, id: 1 }] : [] });
  await touch('touchStart', from);
  // A finger holds a moment before it carries a card; a quick swipe scrolls the page.
  await page.waitForTimeout(400);
  for (let step = 1; step <= 14; step += 1) {
    await touch('touchMove', { x: from.x + ((to.x - from.x) * step) / 14, y: from.y + ((to.y - from.y) * step) / 14 });
  }
  await touch('touchEnd');
  await cdp.detach();
};

/** The first row of the Dashboard: two figures side by side, and a card of another section. */
async function cast(page: Page) {
  await openBuilderOnRealRoute(page);
  await page.getByTestId('page-tab-dashboard').click();
  await waitForStableCanvas(page);
  const start = await settled(page);
  const figures = start.filter((rect) => rect.id.includes('kpi')).sort((a, b) => a.y - b.y || a.x - b.x);
  const other = start.filter((rect) => !rect.id.includes('kpi')).sort((a, b) => b.y - a.y)[0]!;
  expect(figures[1]!.y).toBe(figures[0]!.y);
  return { start, first: figures[0]!, second: figures[1]!, other };
}

for (const [name, gesture, hasTouch] of [
  ['mouse', mouse, false],
  ['touch', finger, true],
] as const) {
  test.describe(name, () => {
    test.use({ hasTouch });

    test('a card changes place inside its section, and undo brings it back', async ({ page }) => {
      const { start, first, second } = await cast(page);
      await gesture(page, centre(first), { x: second.x + second.w * 0.75, y: centre(second).y });
      const after = await settled(page);
      expect(byId(after, first.id).x).toBeGreaterThan(byId(after, second.id).x);
      expectTidy(after);
      await page.keyboard.press('Control+z');
      expect(await settled(page)).toEqual(start);
    });

    test('a card carried to another section comes back home', async ({ page }) => {
      const { start, first, other } = await cast(page);
      // Stored cells, not pixels: the page may scroll under a card held near its edge.
      const cells = async () => Object.fromEntries(await Promise.all(start.map(async ({ id }) => [id, await placementOf(page, id)] as const)));
      const before = await cells();
      await gesture(page, centre(first), centre(other));
      expectTidy(await settled(page));
      const after = await cells();
      // Every other section is untouched, and the card is still on its own row.
      for (const { id } of start.filter((entry) => !entry.id.includes('kpi'))) expect(after[id], id).toEqual(before[id]);
      expect(after[first.id]!.y).toBe(before[first.id]!.y);
    });
  });
}

test('a card is resized by its edge and its neighbour takes the room', async ({ page }) => {
  const { start } = await cast(page);
  const cards = start.filter((rect) => !rect.id.includes('kpi'));
  const left = cards.find((rect) => cards.some((entry) => entry.y === rect.y && entry.x > rect.x))!;
  const right = cards.filter((rect) => rect.y === left.y && rect.x > left.x).sort((a, b) => a.x - b.x)[0]!;
  await page.mouse.click(centre(left).x, centre(left).y);
  const handle = page.getByTestId(`${left.id.replace('canvas-box-', 'canvas-handle-')}-e`);
  await handle.waitFor({ state: 'visible' });
  // Selecting may open the settings panel, which moves the page.
  const before = await settled(page);
  const grip = (await handle.boundingBox())!;
  const from = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 };
  await mouse(page, from, { x: from.x - byId(before, left.id).w * 0.4, y: from.y });
  const after = await settled(page);
  expect(byId(after, left.id).w).toBeLessThan(byId(before, left.id).w);
  expect(byId(after, right.id).w).toBeGreaterThan(byId(before, right.id).w);
  expect(after).toHaveLength(start.length);
  expectTidy(after);
});

test('a block dragged from the list is added, and nothing overlaps', async ({ page }) => {
  const { start, first } = await cast(page);
  await page.getByTestId('rail-item-widgets').click();
  await settled(page);
  const { landing, addedId } = await realPaletteDrop(page, 'text-block', centre(byId(await settled(page), first.id)));
  expect(landing, 'where it will land is shown').not.toBeNull();
  expect(addedId).not.toBeNull();
  const after = await settled(page);
  expect(after).toHaveLength(start.length + 1);
  expectTidy(after);
});

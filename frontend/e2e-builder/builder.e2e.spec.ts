import { expect, test, type Page } from '@playwright/test';

import { openBuilderOnRealRoute, openPageTab, openRail, waitForStableCanvas, zoomPercent } from './realRoute';

/**
 * POS builder e2e — the assertions that jsdom cannot make honestly, in a REAL
 * Chromium, on the REAL /pos-generator route (backend mocked with `page.route`,
 * see `realRoute.ts`).
 *
 *   - the builder mounts through the portal wizard and paints the till screen;
 *   - applying a sector template yields distinct, non-overlapping boxes;
 *   - undo / redo round-trips that template exactly;
 *   - edit-mode and preview-mode boxes are identical.
 *
 * Moving and resizing cards: `e2e/builder-drag.spec.ts`.
 */

const EDIT_CANVAS = '[data-pb-canvas="edit"]';
const PREVIEW_CANVAS = '[data-pb-canvas="preview"]';

let pageErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
});

/** A fresh start from the shop's trade: folded at the bottom of « Model & theme ». */
async function applyTemplate(page: Page, name: string) {
  await openRail(page, 'templates');
  await page.getByTestId('model-theme-trade-toggle').click();
  // The button's accessible name is its label plus its description.
  await page.getByTestId('sector-templates').getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await page.getByRole('button', { name: 'Apply this template', exact: true }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await waitForStableCanvas(page);
}

async function allBoxRectangles(page: Page, scope = EDIT_CANVAS) {
  const ids = await page.locator(`${scope} [data-testid^="canvas-box-"]`).evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute('data-testid')!),
  );
  const out: { id: string; x: number; y: number; width: number; height: number }[] = [];
  for (const id of ids) {
    const box = await page.locator(`${scope} [data-testid="${id}"]`).boundingBox();
    if (box) out.push({ id, ...box });
  }
  return out;
}

/**
 * The boxes in the page's OWN pixels: trying the till closes the side panels, so the
 * frame is re-centred and may be fitted at another zoom without its layout changing.
 */
async function layoutRectangles(page: Page, scope: string) {
  await waitForStableCanvas(page);
  const { left, top, scale } = await page.locator(scope).evaluate((canvas: HTMLElement) => {
    const rect = canvas.getBoundingClientRect();
    return { left: rect.left, top: rect.top, scale: rect.width / canvas.offsetWidth };
  });
  return (await allBoxRectangles(page, scope)).map((r) => ({
    id: r.id,
    x: (r.x - left) / scale,
    y: (r.y - top) / scale,
    width: r.width / scale,
    height: r.height / scale,
  }));
}

const overlaps = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('mounts the builder through the portal route and paints the till screen', async ({ page }) => {
  await openBuilderOnRealRoute(page);
  await expect(page.getByRole('button', { name: /undo/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /redo/i })).toBeVisible();
  await expect(page.locator('[data-testid="builder-canvas"]')).toHaveAttribute('data-pb-canvas', 'edit');
  // FITTED on arrival, and the editor opens on the till screen.
  expect(await zoomPercent(page)).toBeGreaterThan(0);
  await expect(page.locator(`${EDIT_CANVAS} [data-testid^="canvas-box-"]`).first()).toBeVisible();
  await expect(page.getByTestId('page-tab-sales')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('rail-item-templates')).toHaveAttribute('aria-pressed', 'true');
  // At 1440px both sides fit beside the till: the right panel is docked open too.
  await expect(page.getByTestId('builder-left-panel')).toHaveAttribute('data-state', 'open');
  await expect(page.getByTestId('builder-inspector-panel')).toHaveAttribute('data-state', 'open');
  expect(pageErrors).toEqual([]);
});

test('applying a template lays out distinct, non-overlapping bounding boxes', async ({ page }) => {
  await openBuilderOnRealRoute(page);
  await applyTemplate(page, 'Restaurant');
  await expect(page.locator(`${EDIT_CANVAS} [data-testid^="canvas-box-"]`)).not.toHaveCount(0);

  const rects = await allBoxRectangles(page);
  expect(rects.length).toBeGreaterThanOrEqual(2);
  const positions = new Set(rects.map((r) => `${Math.round(r.x)},${Math.round(r.y)}`));
  expect(positions.size).toBeGreaterThanOrEqual(2);
  for (const r of rects) {
    expect(r.width).toBeGreaterThan(0);
    expect(r.height).toBeGreaterThan(0);
  }
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      expect(overlaps(rects[i]!, rects[j]!), `${rects[i]!.id} vs ${rects[j]!.id} overlap`).toBe(false);
    }
  }
  expect(pageErrors).toEqual([]);
});

test('undo reverses the template and redo restores it exactly', async ({ page }) => {
  await openBuilderOnRealRoute(page);
  // A fresh project already shows a till screen: the template is compared
  // against THAT, not against an empty canvas.
  const original = await allBoxRectangles(page);
  await applyTemplate(page, 'Restaurant');
  const before = await allBoxRectangles(page);

  const undo = page.getByRole('button', { name: /undo/i });
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect
    .poll(async () => (await allBoxRectangles(page)).map((r) => r.id).sort())
    .toEqual(original.map((r) => r.id).sort());

  await page.getByRole('button', { name: /redo/i }).click();
  await expect
    .poll(async () => (await allBoxRectangles(page)).map((r) => r.id).sort())
    .toEqual(before.map((r) => r.id).sort());
  const after = await allBoxRectangles(page);
  for (const b of before) {
    const a = after.find((r) => r.id === b.id)!;
    expect(a.x).toBeCloseTo(b.x, 1);
    expect(a.y).toBeCloseTo(b.y, 1);
    expect(a.width).toBeCloseTo(b.width, 1);
    expect(a.height).toBeCloseTo(b.height, 1);
  }
  expect(pageErrors).toEqual([]);
});

test('edit-mode and preview-mode boxes are identical', async ({ page }) => {
  await openBuilderOnRealRoute(page);
  await applyTemplate(page, 'Restaurant');

  const edit = await layoutRectangles(page, EDIT_CANVAS);
  expect(edit.length).toBeGreaterThanOrEqual(2);

  await page.getByTestId('topbar-try').click();
  await expect(page.locator('[data-testid="builder-canvas"]')).toHaveAttribute('data-pb-canvas', 'preview');
  await expect(page.locator(PREVIEW_CANVAS)).toBeVisible();

  const preview = await layoutRectangles(page, PREVIEW_CANVAS);
  expect(preview.map((r) => r.id).sort()).toEqual(edit.map((r) => r.id).sort());
  // The editor places cards on whole pixels, the preview on the exact fraction.
  for (const e of edit) {
    const p = preview.find((r) => r.id === e.id)!;
    expect(Math.abs(p.x - e.x), `${e.id} x`).toBeLessThanOrEqual(1);
    expect(Math.abs(p.y - e.y), `${e.id} y`).toBeLessThanOrEqual(1);
    expect(Math.abs(p.width - e.width), `${e.id} w`).toBeLessThanOrEqual(1);
    expect(Math.abs(p.height - e.height), `${e.id} h`).toBeLessThanOrEqual(1);
  }
  expect(pageErrors).toEqual([]);
});

test('every block below the fold is painted: scrolled into view, it is the element under the pointer', async ({ page }) => {
  await openBuilderOnRealRoute(page);
  await openPageTab(page, 'dashboard');
  await waitForStableCanvas(page);
  const area = page.getByTestId('device-frame-canvas-area');
  // The seeded Dashboard is taller than the grid area: the frame scrolls.
  const { scrollHeight, clientHeight } = await area.evaluate((node) => ({
    scrollHeight: node.scrollHeight,
    clientHeight: node.clientHeight,
  }));
  expect(scrollHeight).toBeGreaterThan(clientHeight);
  // The canvas wrapper grows with its grid instead of clipping it at the fold.
  const frame = await page.getByTestId('editable-canvas-frame').boundingBox();
  const canvas = await page.locator(EDIT_CANVAS).boundingBox();
  expect(frame!.height).toBeGreaterThanOrEqual(canvas!.height - 1);

  await area.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  const lowest = await page.locator(`${EDIT_CANVAS} [data-testid^="canvas-box-"]`).evaluateAll((nodes) => {
    const boxes = nodes as HTMLElement[];
    const last = boxes.reduce((a, b) => (b.getBoundingClientRect().bottom > a.getBoundingClientRect().bottom ? b : a));
    const rect = last.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + Math.min(rect.height / 2, 20));
    return { id: last.dataset.testid, hitInside: !!hit && last.contains(hit) };
  });
  expect(lowest.hitInside, `${lowest.id} is clipped`).toBe(true);
  expect(pageErrors).toEqual([]);
});

test('Layout > side of the menu: Right draws the sidebar after the page', async ({ page }) => {
  await openBuilderOnRealRoute(page);
  await openRail(page, 'widgets');
  await page.getByTestId('pages-menu-bar-toggle').click();
  await page.getByTestId('style-side-right').click();
  const sidebar = await page.getByTestId('pos-sidebar').boundingBox();
  const pageArea = await page.getByTestId('device-frame-canvas-area').boundingBox();
  expect(sidebar!.x).toBeGreaterThanOrEqual(pageArea!.x + pageArea!.width - 1);
  await expect(page.getByTestId('pos-sidebar')).toHaveAttribute('data-pb-side', 'right');
  expect(pageErrors).toEqual([]);
});

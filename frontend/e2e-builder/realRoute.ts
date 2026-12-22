import { expect, type Page } from '@playwright/test';

/**
 * Helpers shared by the builder e2e specs: opening the REAL /pos-generator route
 * with the backend mocked, moving around the editor, and dragging a block in.
 *
 * THE ROUTE. The portal page needs a signed-in user (DashboardLayout sends anyone
 * else to /login) and three API reads before its wizard can reach the builder:
 * clients, sectors and modules-by-category. They are answered here with
 * `page.route`, so no backend runs and no production code is touched. The wizard
 * is then walked like a person would: step 1 (the client is linked to the account
 * and the single sector preselected) -> Next -> step 2 (modules) -> Next -> the
 * editor. The dev server must run with VITE_POS_BUILDER_V1=true
 * (the Playwright config's webServer does).
 */

const API: Record<string, unknown> = {
  '/api/clients': [{ id: 'c1', name: 'Café Test', email: 'cafe@example.test', phone: null }],
  '/api/pos/sectors': {
    // As the backend answers: the catalogue's id, and the editor template it opens
    // (which also picks the sample products).
    sectors: [{ id: 'restaurant', name: 'Restaurant', description: 'Restauration', icon: 'utensils', editorTemplate: 'restaurant' }],
  },
  '/api/modules/by-category': {
    core: [
      { id: 'm1', name: 'pos-core', displayName: 'Caisse', description: 'Cœur', category: 'core', price: 0 },
      { id: 'm2', name: 'reports', displayName: 'Rapports', description: 'Rapports', category: 'core', price: 0 },
    ],
    stock: [{ id: 'm3', name: 'inventory', displayName: 'Inventaire', description: 'Stock', category: 'stock', price: 0 }],
    // Every module a builder widget can require (`requiresModule` in the widget
    // registry), so no design shows a "module not enabled" placeholder.
    features: [
      { id: 'm4', name: 'barcode', displayName: 'Code-barres', description: 'Scanner', category: 'features', price: 0 },
      { id: 'm5', name: 'customer-management', displayName: 'Clients', description: 'Fidélité', category: 'features', price: 0 },
      { id: 'm6', name: 'kitchen', displayName: 'Cuisine', description: 'Écran cuisine', category: 'features', price: 0 },
      { id: 'm8', name: 'tables', displayName: 'Tables', description: 'Plan de salle', category: 'features', price: 0 },
    ],
  },
};

const AUTH_USER = { id: 'u1', username: 'e2e', email: 'e2e@example.test', role: 'SUPER_ADMIN' };

/** Answers every portal API call from {@link API} (unknown endpoints get `{}`). */
export async function mockPortalApi(page: Page): Promise<void> {
  await page.route('**/api/**', (route) => {
    const { pathname } = new URL(route.request().url());
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(API[pathname] ?? {}),
    });
  });
}

/**
 * Opens the builder through the real portal route. `fresh` clears localStorage
 * first (drafts, history, the welcome flag) and signs the e2e user back in.
 */
export async function openBuilderOnRealRoute(page: Page, { fresh = true } = {}): Promise<void> {
  await mockPortalApi(page);
  // Any same-origin page works for seeding storage; /login needs no auth.
  await page.goto('/login');
  await page.evaluate(
    ({ user, fresh }) => {
      if (fresh) localStorage.clear();
      localStorage.setItem('authToken', 'e2e');
      localStorage.setItem('authUser', JSON.stringify(user));
    },
    { user: AUTH_USER, fresh },
  );
  await page.goto('/pos-generator');
  await page.getByRole('button', { name: 'Suivant' }).click();
  // Step 2: select every module of the mocked licence, as a client with the full
  // licence would. Each click turns its button into "Tout désélectionner".
  const selectAll = page.getByRole('button', { name: 'Tout sélectionner' });
  await selectAll.first().waitFor({ state: 'visible' });
  while ((await selectAll.count()) > 0) await selectAll.first().click();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('[data-testid="builder-root"]').waitFor({ state: 'visible', timeout: 60_000 });
  await page.locator('.pb-zoom-plane').waitFor({ state: 'visible' });
  // The canvas is measured asynchronously (ResizeObserver): wait for a real size.
  await expect
    .poll(async () => (await page.locator('.pb-zoom-plane').boundingBox())?.width ?? 0, { timeout: 15_000 })
    .toBeGreaterThan(0);
  // First run shows the welcome card over the top of the canvas; these specs are
  // about the canvas, so it is dismissed (as a person would).
  const welcome = page.getByTestId('welcome-dismiss');
  if (await welcome.isVisible()) await welcome.click();
}

/**
 * The mocked licence enables every module a widget can require, so no widget on
 * the page may show the "module not enabled" placeholder.
 */
export async function expectNoDisabledWidget(page: Page): Promise<void> {
  await expect(page.locator('[data-testid="builder-canvas-viewport"] [data-testid="widget-disabled"]')).toHaveCount(0);
}

export type RailSection = 'templates' | 'appearance' | 'widgets' | 'sale' | 'pages';

/** Shows a section of the left rail. Clicking the ACTIVE one would collapse its panel. */
export async function openRail(page: Page, id: RailSection): Promise<void> {
  const rail = page.getByTestId(`rail-item-${id}`);
  if ((await rail.getAttribute('aria-pressed')) !== 'true') await rail.click();
  await expect(rail).toHaveAttribute('aria-pressed', 'true');
}

/** Shows a page of the till on the canvas, with the tabs under it. */
export async function openPageTab(page: Page, pageId: string): Promise<void> {
  const tab = page.getByTestId(`page-tab-${pageId}`);
  if (await tab.isVisible()) await tab.click();
  else {
    await page.getByTestId('page-tabs-more').click();
    await page.getByTestId(`page-more-${pageId}`).click();
  }
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

/** Opens the models' block and, for one not advised to this trade, the whole list. */
export async function showModel(page: Page, id: string): Promise<void> {
  const toggle = page.getByTestId('model-theme-model-toggle');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  const all = page.getByTestId('design-show-all');
  if (!(await page.getByTestId(`design-card-${id}`).isVisible())) await all.click();
}

/** Applies a model from « Modèle et thème » and confirms. */
export async function applyDesign(page: Page, id: string): Promise<void> {
  await openRail(page, 'templates');
  await showModel(page, id);
  await page.getByTestId(`design-card-${id}`).click();
  await page.getByRole('alertdialog').getByRole('button', { name: /^(Apply the design|Appliquer le design)$/ }).click();
  await expect(page.getByTestId(`design-check-${id}`)).toBeVisible();
  // Off the gallery: a hovered model is previewed over the canvas.
  await page.mouse.move(5, 500);
}

/** Reads the zoom label in the top bar, as a number of percent. */
export async function zoomPercent(page: Page): Promise<number> {
  return Number.parseInt((await page.getByTestId('topbar-zoom').textContent()) ?? '', 10);
}

/**
 * Waits until the canvas stops moving: the side panels animate their width
 * (150ms) and the frame re-centres with them, so geometry read mid-animation
 * would aim the next gesture with a stale origin.
 */
export async function waitForStableCanvas(page: Page): Promise<void> {
  const read = () =>
    page.evaluate(() => {
      const rect = document.querySelector('[data-pb-canvas]')!.getBoundingClientRect();
      return `${rect.left.toFixed(1)},${rect.top.toFixed(1)},${rect.width.toFixed(1)}`;
    });
  let previous = await read();
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await page.waitForTimeout(60);
    const now = await read();
    if (now === previous) return;
    previous = now;
  }
}

/** The committed cell of a canvas box, from the document (`data-pb-placement`). */
export async function placementOf(page: Page, testId: string): Promise<{ x: number; y: number; w: number; h: number }> {
  const raw = (await page.getByTestId(testId).getAttribute('data-pb-placement')) ?? '';
  const [x = NaN, y = NaN, w = NaN, h = NaN] = raw.split(',').map(Number);
  return { x, y, w, h };
}

export async function boxIds(page: Page): Promise<string[]> {
  return page
    .locator('[data-pb-canvas="edit"] [data-testid^="canvas-box-"]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid')!));
}

/**
 * A REAL-MOUSE palette drag (native HTML5 drag & drop, which Chromium starts once
 * the pointer moves a few px with the button down). Returns the landing outline's
 * rect as it stood just before release, and the new box's test id.
 */
export async function realPaletteDrop(
  page: Page,
  type: string,
  target: { x: number; y: number },
): Promise<{ landing: { x: number; y: number } | null; addedId: string | null }> {
  const before = new Set(await boxIds(page));
  const entry = page.getByTestId(`palette-entry-${type}`);
  await entry.scrollIntoViewIfNeeded();
  const from = (await entry.boundingBox())!;
  const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 12, start.y + 12);
  const steps = 14;
  for (let index = 1; index <= steps; index += 1) {
    await page.mouse.move(start.x + (target.x - start.x) * (index / steps), start.y + (target.y - start.y) * (index / steps));
  }
  // The browser fires dragover on the NEXT move, so a 1px wiggle back onto the
  // target flushes the final position before the outline is read.
  await page.mouse.move(target.x + 1, target.y);
  await page.mouse.move(target.x, target.y);
  await page.waitForTimeout(150);
  const landing = await page.getByTestId('canvas-landing').boundingBox();
  await page.mouse.up();
  await expect.poll(async () => (await boxIds(page)).length).toBe(before.size + 1);
  const addedId = (await boxIds(page)).find((id) => !before.has(id)) ?? null;
  return { landing: landing ? { x: landing.x, y: landing.y } : null, addedId };
}

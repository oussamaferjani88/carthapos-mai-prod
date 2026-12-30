import { expect, test } from '@playwright/test';

import { applyDesign, expectNoDisabledWidget, openBuilderOnRealRoute, openRail, showModel } from './realRoute';

/**
 * Designs on the REAL /pos-generator route (backend mocked, see `realRoute.ts`):
 * hover previews Tuiles without changing anything, applying it asks for
 * confirmation and switches the whole POS (labelled sidebar, tiles, ticket), and
 * an item can then be sold end to end in Preview.
 */
test('applies the Tuiles design and sells an item in Preview', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1600, height: 1000 });
  await openBuilderOnRealRoute(page);

  await openRail(page, 'templates');
  await showModel(page, 'tuiles');
  const card = page.getByTestId('design-card-tuiles');
  await card.hover();
  await expect(page.getByTestId('design-preview-overlay')).toBeVisible();
  // Hovering changed nothing: the editor's own frame is still the rail.
  await expect(page.locator('[data-testid="builder-canvas-viewport"] [data-testid="device-frame"]')).toHaveAttribute(
    'data-pb-sidebar',
    'rail',
  );

  await card.click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText(/(Your name, logo and modules are kept|Votre nom, votre logo et vos modules sont conservés)/);
  await dialog.getByRole('button', { name: /^(Apply the design|Appliquer le design)$/ }).click();
  await expect(page.getByTestId('design-check-tuiles')).toBeVisible();
  await page.mouse.move(5, 500);
  await expect(page.locator('[data-testid="builder-canvas-viewport"] [data-testid="device-frame"]')).toHaveAttribute(
    'data-pb-sidebar',
    'labeled',
  );

  // Preview: open Sales from the labelled sidebar and sell two coffees by card.
  await page.getByTestId('topbar-try').click();
  await page.getByTestId('pos-sidebar-nav-sales').click();
  await expectNoDisabledWidget(page);
  const grid = page.locator('[data-testid="product-grid"][data-pb-variant="tiles"]');
  await expect(grid).toBeVisible();
  await page.getByTestId('product-card-p1').click();
  await page.getByTestId('product-card-p1').click();
  await expect(page.getByTestId('ticket-line-p1')).toBeVisible();
  await expect(page.getByTestId('ticket-total')).toHaveText(/5[.,]00/);
  await page.getByTestId('ticket-method-card').click();
  await page.getByTestId('ticket-charge').click();
  await expect(page.getByTestId('receipt-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('ticket-line-p1')).toHaveCount(0);

  expect(errors).toEqual([]);
});

/**
 * Service on the real route: the dark rail, menu buttons and the table order,
 * paid by card.
 */
test('applies the Service design and pays a table order', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1600, height: 1000 });
  await openBuilderOnRealRoute(page);

  await applyDesign(page, 'service');
  const frame = page.locator('[data-testid="builder-canvas-viewport"] [data-testid="device-frame"]');
  await expect(frame).toHaveAttribute('data-pb-sidebar', 'rail');

  await page.getByTestId('topbar-try').click();
  await page.getByTestId('pos-sidebar-nav-sales').click();
  await expectNoDisabledWidget(page);
  await expect(page.locator('[data-testid="product-grid"][data-pb-variant="buttons"]')).toBeVisible();
  await page.getByTestId('product-card-p1').click();
  await page.getByTestId('order-inc-p1').click();
  await expect(page.getByTestId('order-total')).toHaveText(/5[.,]00/);

  // The till sends to the kitchen before payment; it cannot split a bill yet.
  await expect(page.getByTestId('order-table')).toBeVisible();
  await expect(page.getByTestId('order-send')).toBeVisible();
  await expect(page.getByTestId('order-split')).toHaveCount(0);

  await page.getByTestId('order-pay-card').click();
  await expect(page.getByTestId('receipt-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('order-line-p1')).toHaveCount(0);

  expect(errors).toEqual([]);
});

/**
 * Epure on the real route: the first design on the 'top' shell. The clean list,
 * filtered by the underlined tabs, and a sale paid by card from the
 * single-rule ticket. The mocked licence includes the "barcode" module, so the
 * search field is live and filters the list.
 */
test('applies the Epure design on the top shell and sells from the list', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1600, height: 1000 });
  await openBuilderOnRealRoute(page);

  await applyDesign(page, 'epure');
  const frame = page.locator('[data-testid="builder-canvas-viewport"] [data-testid="device-frame"]');
  await expect(frame).toHaveAttribute('data-pb-sidebar', 'top');

  await page.getByTestId('topbar-try').click();
  await page.getByTestId('pos-sidebar-nav-sales').click();
  await expectNoDisabledWidget(page);
  await expect(page.locator('[data-testid="product-grid"][data-pb-variant="list"]')).toBeVisible();
  await page.getByTestId('search-input').fill('brik');
  await expect(page.getByTestId(/^product-card-/)).toHaveCount(1);
  await page.getByTestId('search-input').fill('');
  await page.getByTestId('category-pill-Entrées').click();
  await expect(page.getByTestId(/^product-card-/)).toHaveCount(4);
  await page.getByTestId('product-add-p9').click();
  await page.getByTestId('comptoir-inc-p9').click();
  await expect(page.getByTestId('ticket-total')).toHaveText(/3[.,]60/);
  await page.getByTestId('comptoir-pay-card').click();
  await expect(page.getByTestId('receipt-dialog')).toContainText(/Card|Carte/);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('ticket-line-p9')).toHaveCount(0);

  expect(errors).toEqual([]);
});

/**
 * Analytique on the real route: the light rail, the area chart with its hover
 * tooltip, and a sale in Preview that moves the revenue sparkline.
 */
test('applies the Analytique design, reads the area chart and moves a sparkline with a sale', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1600, height: 1000 });
  await openBuilderOnRealRoute(page);

  await applyDesign(page, 'analytique');
  const viewport = page.locator('[data-testid="builder-canvas-viewport"]');
  await expect(viewport.getByTestId('pos-sidebar')).toHaveAttribute('data-pb-tone', 'light');

  await page.getByTestId('topbar-try').click();
  await page.getByTestId('pos-sidebar-nav-dashboard').click();
  await expectNoDisabledWidget(page);
  const chart = page.getByTestId('revenue-area-chart');
  await expect(chart).toBeVisible();
  const box = (await chart.boundingBox())!;
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2);
  await expect(page.getByTestId('revenue-area-tooltip')).toBeVisible();
  const sparkline = page.getByTestId('kpi-sparkline').first();
  await expect(sparkline).toHaveAttribute('data-pb-last', '124750');

  await page.getByTestId('pos-sidebar-nav-sales').click();
  await expectNoDisabledWidget(page);
  await page.getByTestId('product-card-p1').click();
  await page.getByTestId('comptoir-pay-cash').click();
  await expect(page.getByTestId('receipt-dialog')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByTestId('pos-sidebar-nav-dashboard').click();
  await expectNoDisabledWidget(page);
  await expect(page.getByTestId('kpi-sparkline').first()).toHaveAttribute('data-pb-last', '125000');

  expect(errors).toEqual([]);
});

/**
 * Classique on the real route: applying the reference design after another one
 * brings back the rail and the classic widgets, and the classic cart sells.
 */
test('applies Classique over another design and sells with the classic cart', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1600, height: 1000 });
  await openBuilderOnRealRoute(page);

  for (const id of ['tuiles', 'classique']) await applyDesign(page, id);
  const frame = page.locator('[data-testid="builder-canvas-viewport"] [data-testid="device-frame"]');
  await expect(frame).toHaveAttribute('data-pb-sidebar', 'rail');
  await expect(page.getByTestId('design-check-tuiles')).toHaveCount(0);

  await page.getByTestId('topbar-try').click();
  await page.getByTestId('pos-sidebar-nav-sales').click();
  await expectNoDisabledWidget(page);
  const grid = page.locator('[data-testid="product-grid"]');
  await expect(grid).toBeVisible();
  await expect(grid).not.toHaveAttribute('data-pb-variant', /.+/);
  await page.getByTestId('product-card-p1').click();
  await page.getByTestId('product-card-p1').click();
  await expect(page.getByTestId('cart-line-p1')).toBeVisible();
  await page.getByTestId('cart-pay').click();
  await expect(page.getByTestId('receipt-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('cart-line-p1')).toHaveCount(0);

  expect(errors).toEqual([]);
});

import { expect, test } from '@playwright/test';

import { applyDesign, expectNoDisabledWidget, openBuilderOnRealRoute } from './realRoute';

/**
 * The nine bright models on the real route: each is applied, then sells in Preview with
 * its own tiles, ticket and pad. SHOTS=<folder> also keeps a picture of each.
 */
const MODELS = [
  { id: 'mosaique', grid: 'mosaic', cart: 'check' },
  { id: 'vitrine', grid: 'showcase', cart: 'bag' },
  { id: 'rayon', grid: 'quick', cart: 'register' },
  { id: 'nocturne', grid: 'poster', cart: 'check' },
  { id: 'rendezvous', grid: 'services', cart: 'check' },
  { id: 'minute', grid: 'cards', cart: 'counter' },
  { id: 'initiales', grid: 'letters', cart: 'check' },
  { id: 'studio', grid: 'studio', cart: 'bag' },
  { id: 'officine', grid: 'results', cart: 'check' },
];
const SHOTS = process.env.SHOTS;

test.describe.configure({ mode: 'parallel' });

for (const { id, grid, cart } of MODELS) {
  test(`${id}: applied, then sells in Preview`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1720, height: 980 });
    await openBuilderOnRealRoute(page);
    await applyDesign(page, id);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${id}-editor.png` });

    await page.getByTestId('topbar-try').click();
    const frame = page.locator('[data-testid="builder-canvas-viewport"] [data-testid="device-frame"]');
    await expect(frame).toHaveAttribute('data-pb-sidebar', id === 'studio' ? 'rail' : 'bottom');
    if (SHOTS) {
      await page.getByTestId('pos-sidebar-nav-dashboard').click();
      await page.waitForTimeout(700);
      await frame.screenshot({ path: `${SHOTS}/${id}-dashboard.png` });
    }
    await page.getByTestId('pos-sidebar-nav-sales').click();
    await expectNoDisabledWidget(page);
    await expect(page.locator(`[data-testid="product-grid"][data-pb-variant="${grid}"]`)).toBeVisible();

    await page.getByTestId('product-card-p1').click();
    await page.getByTestId('product-card-p1').click();
    await page.getByTestId('product-card-p9').click();
    const ticket = page.locator(`[data-pb-variant="${cart}"]`).filter({ has: page.getByTestId('ticket-total') });
    await expect(ticket.getByTestId('ticket-line-p9')).toBeVisible();
    await ticket.getByTestId('check-inc-p9').click();
    await expect(page.getByTestId('ticket-total')).toHaveText(/8[.,]60/);
    if (SHOTS) await frame.screenshot({ path: `${SHOTS}/${id}.png` });

    if (id === 'rayon') {
      // 10 given for 8.60: the change is on the pad, and no window asks again.
      await page.getByTestId('cash-pad-1').click();
      await page.getByTestId('cash-pad-0').click();
      await expect(page.getByTestId('cash-pad-change')).toHaveText(/1[.,]40/);
      await page.getByTestId('cash-pad-pay').click();
    } else {
      await page.getByTestId('comptoir-pay-card').click();
    }
    await expect(page.getByTestId('receipt-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('ticket-line-p1')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

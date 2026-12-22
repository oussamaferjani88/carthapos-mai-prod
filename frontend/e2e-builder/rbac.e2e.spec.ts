import { expect, test, type Page } from '@playwright/test';

import { applyDesign, expectNoDisabledWidget, openBuilderOnRealRoute } from './realRoute';

/**
 * Preview RBAC on the REAL /pos-generator route (backend mocked, see
 * `realRoute.ts`): as the super admin, create a cashier with Dashboard, Stock
 * and Sales; view as that cashier (only those pages, landing on Sales, no Users
 * page); sell; back as the admin, the sale is on the Dashboard.
 */

/** How each design's cart takes payment. */
const CHECKOUT: Record<string, { readonly add: string; readonly pay: string }> = {
  classique: { add: 'product-card-p1', pay: 'cart-pay' },
  tuiles: { add: 'product-card-p1', pay: 'ticket-charge' },
};

async function viewAs(page: Page, userId: string): Promise<void> {
  await page.getByTestId('preview-as-trigger').click();
  await page.getByTestId('preview-as-user').selectOption(userId);
  await page.keyboard.press('Escape');
}

const sidebarItems = (page: Page) =>
  page
    .locator('[data-testid="builder-canvas-viewport"] [data-testid="pos-sidebar"] [data-testid^="pos-sidebar-item-"]')
    .evaluateAll((items) => items.map((item) => item.getAttribute('data-testid')!.replace('pos-sidebar-item-', '')));

for (const designId of ['classique', 'tuiles'] as const) {
  test(`${designId}: a cashier created in Preview sees only their pages, lands on Sales and sells`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1600, height: 1000 });
    await openBuilderOnRealRoute(page);

    await applyDesign(page, designId);

    // Preview as the super admin: every page, the Users page included.
    await page.getByTestId('topbar-try').click();
    expect(await sidebarItems(page)).toContain('users');
    await page.getByTestId('pos-sidebar-nav-users').click();
    await expectNoDisabledWidget(page);
    await expect(page.getByTestId('users-row-u1')).toBeVisible();

    // Create the cashier: Dashboard (read), Stock (read + write), Sales (read + write).
    await page.getByTestId('users-add').click();
    const dialog = page.getByTestId('user-dialog');
    await dialog.getByTestId('user-name').fill('Nadia Caisse');
    await dialog.getByTestId('user-email').fill('nadia@pos.local');
    await expect(dialog.getByTestId('user-role')).toHaveValue('cashier');
    await dialog.getByTestId('user-perm-reports-read').uncheck();
    await dialog.getByTestId('user-perm-dashboard-read').check();
    await dialog.getByTestId('user-perm-select-inventory').click();
    await expect(dialog.getByTestId('user-permission-summary')).toHaveText('5 permissions');
    await dialog.getByTestId('user-save').click();
    await expect(page.getByTestId('users-row-u4')).toContainText('Nadia Caisse');

    // View as the cashier: only her pages, landing on Sales, no Users page. The
    // register (Caisse) comes with the Sales permission.
    await viewAs(page, 'u4');
    await expect.poll(() => sidebarItems(page)).toEqual(['dashboard', 'sales', 'caisse', 'products', 'inventory']);
    await expect(page.getByTestId('pos-sidebar-item-sales')).toHaveAttribute('data-pb-active', 'true');
    await expect(page.getByTestId('pos-sidebar-nav-users')).toHaveCount(0);
    await expect(page.locator('[data-testid="builder-canvas-viewport"]')).toContainText('Nadia Caisse');
    await expectNoDisabledWidget(page);

    // Sell one espresso.
    const { add, pay } = CHECKOUT[designId]!;
    await page.getByTestId(add).click();
    await page.getByTestId(pay).click();
    await expect(page.getByTestId('receipt-dialog')).toBeVisible();
    await page.keyboard.press('Escape');

    // Back as the admin: the Dashboard shows the sale (1 247,50 + 2,50).
    await viewAs(page, 'u1');
    await expect(page.getByTestId('pos-sidebar-item-dashboard')).toHaveAttribute('data-pb-active', 'true');
    await expect(page.locator('[data-testid="builder-canvas-viewport"] [data-testid="preview-grid"]')).toContainText('1250.00');

    expect(errors).toEqual([]);
  });
}

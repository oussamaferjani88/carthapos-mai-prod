import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, type Page } from '@playwright/test';

import { openBuilderOnRealRoute, openRail, showModel } from './realRoute';

/**
 * A first-time shop owner's walk through the editor, on the REAL /pos-generator route
 * (backend mocked), at 1366x768, in French: pick a template, apply a design, change the
 * colours and the name, upload a logo, add and remove a block, undo, try the POS,
 * publish. A screenshot per step goes to frontend/e2e-artifacts/ux/ (path resolved from
 * this file), with the step timings in ux-steps.json. The findings are written up in
 * src/features/pos-builder/EDITOR_UX_REVIEW.md.
 */

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'e2e-artifacts', 'ux');

// A real 1x1 PNG (red), as a logo file.
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
  'base64',
);

const steps: { step: string; ms: number; screenshot: string }[] = [];

async function shot(page: Page, step: string, started: number) {
  const file = `${String(steps.length + 1).padStart(2, '0')}-${step}.png`;
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT, file) });
  steps.push({ step, ms: Date.now() - started, screenshot: `frontend/e2e-artifacts/ux/${file}` });
}

test('a first-time owner designs, tries and publishes a POS', async ({ page }) => {
  test.setTimeout(240_000);
  test.slow();
  fs.mkdirSync(OUT, { recursive: true });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1366, height: 768 });

  let t = Date.now();
  await page.goto('/login');
  await page.evaluate(() => localStorage.setItem('pb:editor-language', 'fr'));
  await openBuilderOnRealRoute(page, { fresh: false });
  await shot(page, 'open-editor', t);

  // The editor in French (top bar "…" → Langue de l'éditeur).
  t = Date.now();
  await page.getByTestId('topbar-more').click();
  await shot(page, 'menu-editor-language', t);
  await page.getByTestId('topbar-editor-language-fr').click();

  // 1. Start from a template.
  t = Date.now();
  await openRail(page, 'templates');
  await shot(page, 'templates-panel', t);
  t = Date.now();
  await page.getByTestId('model-theme-trade-toggle').click();
  await page.getByTestId('sector-templates').getByRole('button', { name: /^Café/ }).click();
  await shot(page, 'template-confirm', t);
  await page.getByRole('alertdialog').getByRole('button').last().click();
  await shot(page, 'template-applied', t);

  // 2. Apply a design.
  t = Date.now();
  await showModel(page, 'tuiles');
  await page.getByTestId('design-card-tuiles').hover();
  await shot(page, 'design-hover', t);
  t = Date.now();
  await page.getByTestId('design-card-tuiles').click();
  await shot(page, 'design-confirm', t);
  await page.getByRole('alertdialog').getByRole('button').last().click();
  await expect(page.getByTestId('design-check-tuiles')).toBeVisible();
  await page.mouse.move(5, 500);
  await shot(page, 'design-applied', t);

  // 3. Colours (same panel), then the name (Marque).
  t = Date.now();
  await page.getByTestId('model-theme-colors-toggle').click();
  await page.getByTestId('swatch-primary').click();
  await shot(page, 'colour-popover', t);
  await page.getByTestId('swatch-popover-primary').locator('[data-testid^="swatch-preset-primary-"]').nth(3).click();
  await page.keyboard.press('Escape');
  await shot(page, 'colour-applied', t);
  t = Date.now();
  await openRail(page, 'appearance');
  await shot(page, 'brand-panel', t);
  t = Date.now();
  const name = page.locator('#pb-brand-name');
  await name.scrollIntoViewIfNeeded();
  await name.fill('Café du Port');
  await name.press('Enter');
  await shot(page, 'name-changed', t);

  // 4. Logo.
  t = Date.now();
  await page.getByTestId('builder-left-panel').locator('input[type="file"]').first().setInputFiles({
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: PNG_1PX,
  });
  await shot(page, 'logo-uploaded', t);

  // 5. Add and remove a block.
  t = Date.now();
  await openRail(page, 'widgets');
  await shot(page, 'elements-panel', t);
  const before = await page.locator('[data-pb-canvas="edit"] [data-testid^="canvas-box-"]').count();
  t = Date.now();
  await page.getByTestId('palette-entry-text-block').click();
  await expect(page.locator('[data-pb-canvas="edit"] [data-testid^="canvas-box-"]')).toHaveCount(before + 1);
  await shot(page, 'block-added', t);
  t = Date.now();
  await page.keyboard.press('Delete');
  await shot(page, 'block-removed', t);

  // 6. Undo.
  t = Date.now();
  await page.getByTestId('builder-topbar').getByRole('button', { name: /Annuler/ }).first().click();
  await shot(page, 'undo', t);

  // 7. Try the POS.
  t = Date.now();
  await page.getByTestId('topbar-try').click();
  // U1: the pointer is still on the button: "Retour à l'édition" keeps a fill its white
  // text reads on (the editor's teal, hovered).
  await page.waitForTimeout(300);
  const tryColours = await page.getByTestId('topbar-try').evaluate((el) => {
    const s = getComputedStyle(el);
    return { bg: s.backgroundColor, fg: s.color };
  });
  expect(tryColours.fg).toBe('rgb(255, 255, 255)');
  expect(tryColours.bg).toBe('rgb(11, 95, 89)');
  await shot(page, 'try-it', t);
  await page.getByTestId('pos-sidebar-nav-sales').click();
  await page.getByTestId('product-card-p1').click();
  await shot(page, 'try-it-sale', t);
  await page.keyboard.press('Escape');
  await page.getByTestId('topbar-try').click().catch(() => undefined);

  // 8. Publish.
  t = Date.now();
  await page.getByTestId('topbar-publish').click();
  await shot(page, 'published', t);
  // U2: finishing the design says so in a shop owner's words, and goes on to the next
  // step of the wizard (the licence).
  await expect(page.getByText('Mise en page sauvegardée.').first()).toBeVisible();
  await expect(page.getByTestId('builder-root')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Où la caisse va-t-elle fonctionner ?' })).toBeVisible();
  await expect(page.getByText(/backend/i)).toHaveCount(0);

  fs.writeFileSync(path.join(OUT, 'ux-steps.json'), JSON.stringify({ steps, errors }, null, 1));
  expect(errors).toEqual([]);
});

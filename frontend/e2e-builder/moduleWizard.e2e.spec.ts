import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, type Page } from '@playwright/test';

/**
 * Step 2 of the REAL /pos-generator wizard (backend mocked, as realRoute.ts does), against
 * the module catalogue itself (backend/config/moduleCatalog.json, MODULES_AUDIT.md item 2):
 * for each sector picked in step 1, step 2 shows exactly the catalogue's preset ticked
 * (mandatory set + the sector's modules + their dependencies), locked modules locked,
 * "Bientôt disponible" ones not selectable, and the count right. Going back to step 1 and
 * forward keeps a hand-made change.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(fs.readFileSync(path.resolve(HERE, '..', '..', 'backend', 'config', 'moduleCatalog.json'), 'utf8'));

type CatalogModule = { id: string; category: string; mandatory: boolean; availability: string; dependencies: string[]; name: { fr: string }; description: { fr: string } };
const modules: CatalogModule[] = catalog.modules;
const mandatory = modules.filter((m) => m.mandatory).map((m) => m.id);
const sellable = modules.filter((m) => m.availability === 'real').length;

function preset(sectorModules: string[]): string[] {
  const out = new Set<string>();
  const visit = (id: string) => {
    if (out.has(id)) return;
    out.add(id);
    modules.find((m) => m.id === id)!.dependencies.forEach(visit);
  };
  [...mandatory, ...sectorModules].forEach(visit);
  return [...out].sort();
}

/** The backend's answers: rows with cuid ids and catalogue data, sectors with presets. */
const byCategory: Record<string, unknown[]> = {};
for (const m of modules) {
  (byCategory[m.category] ??= []).push({
    id: `cuid-${m.id}`, name: m.id, displayName: m.name.fr, description: m.description.fr, category: m.category,
    isCore: m.mandatory, mandatory: m.mandatory, availability: m.availability, dependencies: m.dependencies,
  });
}
const sectors = catalog.sectors.map((s: { id: string; icon: string; name: { fr: string }; description: { fr: string }; modules: string[]; editorTemplate: string }) => ({
  id: s.id, name: s.name.fr, description: s.description.fr, icon: s.icon, editorTemplate: s.editorTemplate, defaultModules: preset(s.modules),
}));
const API: Record<string, unknown> = {
  '/api/clients': [{ id: 'c1', name: 'Café Test', email: 'cafe@example.test', phone: null }],
  '/api/pos/sectors': { sectors },
  '/api/modules/by-category': byCategory,
};

async function openWizard(page: Page) {
  await page.route('**/api/**', (route) => {
    const { pathname } = new URL(route.request().url());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(API[pathname] ?? {}) });
  });
  await page.goto('/login');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('authToken', 'e2e');
    localStorage.setItem('authUser', JSON.stringify({ id: 'u1', username: 'e2e', email: 'e2e@example.test', role: 'SUPER_ADMIN' }));
  });
  await page.goto('/pos-generator');
  await expect(page.getByRole('radiogroup', { name: "Secteur d'activité" })).toBeVisible();
}

async function chooseSector(page: Page, name: string) {
  await page.getByRole('radio', { name, exact: true }).click();
}

/** The catalogue ids whose card shows as ticked (selected or locked). */
async function ticked(page: Page): Promise<string[]> {
  const cards = page.locator('[data-testid^="module-card-"]');
  await expect(cards).toHaveCount(modules.length);
  return (await cards.evaluateAll((nodes) => nodes
    .filter((n) => ['selected', 'locked'].includes(n.getAttribute('data-state') ?? ''))
    .map((n) => n.getAttribute('data-testid')!.replace('module-card-', '')))).sort();
}

test('the first sector, chosen automatically, applies its preset', async ({ page }) => {
  await openWizard(page);
  await page.getByRole('button', { name: 'Suivant' }).click();
  expect(await ticked(page)).toEqual(sectors[0].defaultModules);
});

for (const sector of sectors) {
  test(`sector ${sector.id}: step 2 shows the catalogue preset`, async ({ page }) => {
    await openWizard(page);
    await chooseSector(page, sector.name);
    await page.getByRole('button', { name: 'Suivant' }).click();
    expect(await ticked(page)).toEqual(sector.defaultModules);
    await expect(page.getByTestId('module-count')).toHaveText(new RegExp(`${sector.defaultModules.length} sur ${sellable} sélectionnés`));
    for (const id of mandatory) await expect(page.getByTestId(`module-card-${id}`)).toHaveAttribute('data-state', 'locked');
    for (const m of modules.filter((x) => x.availability !== 'real')) {
      await expect(page.getByTestId(`module-card-${m.id}`)).toHaveAttribute('data-state', 'soon');
    }
  });
}

test('the module step scrolls to its last line with the wheel', async ({ page }) => {
  await openWizard(page);
  await page.getByRole('button', { name: 'Suivant' }).click();
  const tip = page.getByText('sélectionnez uniquement les modules dont vous avez besoin');
  await expect(tip).not.toBeInViewport();
  await page.mouse.move(640, 400);
  await page.mouse.wheel(0, 5000);
  await expect(tip).toBeInViewport();
});

test('a hand-made change survives going back to step 1 and forward again', async ({ page }) => {
  await openWizard(page);
  await chooseSector(page, 'Restaurant');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByTestId('module-card-kitchen').click();
  await expect(page.getByTestId('module-card-kitchen')).toHaveAttribute('data-state', 'unselected');
  const soon = page.getByTestId(`module-card-${modules.find((m) => m.availability !== 'real')!.id}`);
  await soon.click({ force: true }); // aria-disabled: Playwright would wait
  await expect(soon).toHaveAttribute('data-state', 'soon');
  await page.getByRole('button', { name: 'Précédent' }).click();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.getByTestId('module-card-kitchen')).toHaveAttribute('data-state', 'unselected');
  await expect(page.getByTestId('module-card-tables')).toHaveAttribute('data-state', 'selected');
});

test('switching sector after a hand-made change asks first: keep, then replace', async ({ page }) => {
  await openWizard(page);
  await chooseSector(page, 'Restaurant');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByTestId('module-card-kitchen').click();
  await expect(page.getByTestId('module-card-kitchen')).toHaveAttribute('data-state', 'unselected');
  await page.getByRole('button', { name: 'Précédent' }).click();

  // Keep: the sector and the hand-made selection stay.
  await chooseSector(page, 'Pharmacie');
  const dialog = page.getByRole('alertdialog', { name: 'Change sector?' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('The “Pharmacie” sector will replace it with its recommended modules.');
  await dialog.getByRole('button', { name: 'Keep my selection' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('radio', { name: 'Restaurant', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.getByTestId('module-card-kitchen')).toHaveAttribute('data-state', 'unselected');
  await expect(page.getByTestId('module-card-tables')).toHaveAttribute('data-state', 'selected');

  // Replace: the new sector's preset.
  await page.getByRole('button', { name: 'Précédent' }).click();
  await chooseSector(page, 'Pharmacie');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Replace my selection' }).click();
  await page.getByRole('button', { name: 'Suivant' }).click();
  const pharmacy = sectors.find((s: { id: string }) => s.id === 'pharmacy');
  expect(await ticked(page)).toEqual(pharmacy.defaultModules);
});

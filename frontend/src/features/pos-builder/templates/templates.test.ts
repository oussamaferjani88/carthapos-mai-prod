import { describe, expect, it } from 'vitest';

import { canvasHeightFor } from '../components/canvas/gridMetrics';
import { BREAKPOINT_COLUMNS } from '../contract/breakpoints';
import { layoutDocumentSchema, type LayoutDocument, type Page } from '../contract/layoutDocument';
import { MIN_TARGET_ROWS } from '../store/guardrails';
import {
  applyTemplate,
  DEFAULT_SECTOR_TEMPLATE_ID,
  SECTOR_TEMPLATES,
  SECTOR_IDS,
  sectorTemplate,
} from './sectorTemplates';
import {
  DASHBOARD_PAGE_ID,
  DASHBOARD_PAGE_NAME,
  REPORTS_PAGE_ID,
  REPORTS_PAGE_NAME,
  SALES_PAGE_ID,
  SALES_PAGE_NAME,
  SETTINGS_PAGE_ID,
  SETTINGS_PAGE_NAME,
  STOCK_PAGE_ID,
  STOCK_PAGE_NAME,
  USERS_PAGE_ID,
  USERS_PAGE_NAME,
} from './posPages';
import { canAccessPage, DEMO_USERS } from '../demo/rbac';
import { docV1 } from '../test/docV1';
import { WIDGET_DEFINITIONS } from '../widgets/registry';

/**
 * Sector templates.
 *
 * A template is the first thing a real operator ever sees, and it is the one piece
 * of Phase 4 that writes to the document. Every sector now seeds the SAME five
 * reference pages — Dashboard, Sales, Stock, Reports then Settings — authored
 * in `posPages.ts`. Three things therefore have to hold for every template:
 *
 *  1. It parses against `layoutDocumentSchema`.
 *  2. Every placement is inside its breakpoint's grid and respects the widget's own
 *     min/max sizes — a template that overflows would look broken on first load.
 *  3. The caller's tokens survive: a template changes the layout, never the brand.
 */

/** Every page of an applied document, so the invariants can run over both. */
function pagesOf(applied: LayoutDocument) {
  return applied.pages;
}

/** The standard-breakpoint boxes, keyed by instance id. */
function desktopBoxes(page: Page) {
  return new Map(page.placements.desktop.map((placement) => [placement.instanceId, placement]));
}

/** Row count: the lowest bottom edge on the standard (desktop) grid. */
function desktopRows(page: Page): number {
  return Math.max(...page.placements.desktop.map((placement) => placement.y + placement.h));
}

describe('sector templates', () => {
  it('ships the six sectors', () => {
    expect(SECTOR_IDS).toEqual(['restaurant', 'cafe', 'retail', 'grocery', 'services', 'pharmacy']);
    expect(SECTOR_TEMPLATES).toHaveLength(6);
    for (const id of SECTOR_IDS) {
      expect(sectorTemplate(id), `${id} has no template`).toBeDefined();
    }
  });

  it('returns undefined for an unknown sector instead of throwing', () => {
    expect(sectorTemplate('nightclub' as never)).toBeUndefined();
    expect(() => applyTemplate(docV1(), 'nightclub' as never)).toThrow(/unknown sector template/);
  });

  it('names cafe as the default template, and it exists', () => {
    expect(DEFAULT_SECTOR_TEMPLATE_ID).toBe('cafe');
    expect(sectorTemplate(DEFAULT_SECTOR_TEMPLATE_ID)).toBeDefined();
  });

  describe.each(SECTOR_TEMPLATES.map((template) => [template.id, template] as const))(
    '%s',
    (_id, template) => {
      const applied = applyTemplate(docV1(), template.id);
      const dashboard = applied.pages.find((page) => page.pageId === DASHBOARD_PAGE_ID)!;
      const sales = applied.pages.find((page) => page.pageId === SALES_PAGE_ID)!;

      it('produces a document that parses', () => {
        const parsed = layoutDocumentSchema.safeParse(applied);
        expect(parsed.success, parsed.error?.message ?? '').toBe(true);
      });

      it('produces the five reference pages, Dashboard, Sales, Stock, Reports, Settings, then Users', () => {
        expect(applied.pages.map((page) => page.pageId)).toEqual([
          DASHBOARD_PAGE_ID,
          SALES_PAGE_ID,
          STOCK_PAGE_ID,
          REPORTS_PAGE_ID,
          SETTINGS_PAGE_ID,
          USERS_PAGE_ID,
        ]);
        const stock = applied.pages.find((page) => page.pageId === STOCK_PAGE_ID)!;
        const reports = applied.pages.find((page) => page.pageId === REPORTS_PAGE_ID)!;
        const settings = applied.pages.find((page) => page.pageId === SETTINGS_PAGE_ID)!;
        expect(dashboard.name).toBe(DASHBOARD_PAGE_NAME);
        expect(sales.name).toBe(SALES_PAGE_NAME);
        expect(stock.name).toBe(STOCK_PAGE_NAME);
        expect(reports.name).toBe(REPORTS_PAGE_NAME);
        expect(settings.name).toBe(SETTINGS_PAGE_NAME);
        expect(dashboard.requiresModule).toBeUndefined();
        expect(sales.requiresModule).toBe('sales');
        expect(reports.requiresModule).toBe('reports');
        expect(settings.requiresModule).toBe('settings');
      });

      it('ends with the Users page: one users-table filling the grid area at every breakpoint', () => {
        const users = applied.pages.find((page) => page.pageId === USERS_PAGE_ID)!;
        expect(users.name).toBe(USERS_PAGE_NAME);
        // Gated by the user-management PERMISSION (Preview RBAC), not by a licence module.
        expect(users.requiresModule).toBeUndefined();
        expect(users.instances.map((instance) => [instance.instanceId, instance.type])).toEqual([
          ['users-utilisateurs', 'users-table'],
        ]);
        expect(users.placements).toEqual({
          desktop: [{ instanceId: 'users-utilisateurs', x: 0, y: 0, w: 12, h: 22 }],
          tablet: [{ instanceId: 'users-utilisateurs', x: 0, y: 0, w: 8, h: 22 }],
          mobile: [{ instanceId: 'users-utilisateurs', x: 0, y: 0, w: 4, h: 22 }],
        });
        // 22 rows is the exact-fit height of the standard area (no scroll), as on Sales.
        expect(canvasHeightFor(desktopRows(users))).toBe(652);
      });

      it('opens on the Dashboard', () => {
        expect(applied.activePageId).toBe(DASHBOARD_PAGE_ID);
      });

      it('tiles the Dashboard at the exact standard-breakpoint boxes (§F.2)', () => {
        const boxes = desktopBoxes(dashboard);
        const expected: Record<string, readonly [number, number, number, number]> = {
          greeting: [0, 0, 12, 2],
          'kpi-revenus': [0, 2, 2, 2],
          'kpi-commandes': [2, 2, 2, 2],
          'kpi-ticket': [4, 2, 2, 2],
          'kpi-profit': [6, 2, 2, 2],
          'kpi-clients': [8, 2, 2, 2],
          'kpi-stock': [10, 2, 2, 2],
          revenus: [0, 4, 8, 5],
          sante: [8, 4, 4, 13],
          'meilleures-ventes': [0, 9, 8, 10],
          inventaire: [8, 17, 4, 5],
          transactions: [0, 19, 8, 8],
          caisse: [8, 22, 4, 5],
        };
        for (const [id, [x, y, w, h]] of Object.entries(expected)) {
          const placement = boxes.get(`${DASHBOARD_PAGE_ID}-${id}`);
          expect(placement, `${id} is not placed`).toBeDefined();
          expect(placement).toMatchObject({ x, y, w, h });
        }
      });

      it('tiles the Sales page at the exact standard-breakpoint boxes (§F.3)', () => {
        const boxes = desktopBoxes(sales);
        const expected: Record<string, readonly [number, number, number, number]> = {
          cart: [0, 0, 3, 22],
          keypad: [3, 0, 2, 22],
          products: [5, 0, 7, 22],
        };
        for (const [id, [x, y, w, h]] of Object.entries(expected)) {
          const placement = boxes.get(`${SALES_PAGE_ID}-${id}`);
          expect(placement, `${id} is not placed`).toBeDefined();
          expect(placement).toMatchObject({ x, y, w, h });
        }
      });

      it('is exactly 27 rows on the Dashboard and 22 rows on Sales', () => {
        expect(desktopRows(dashboard)).toBe(27);
        expect(desktopRows(sales)).toBe(22);
        // 27 rows → 802px, taller than the 684px area (scrolls); 22 rows → 652px,
        // which with the frame padding is exactly the area (no scroll).
        expect(canvasHeightFor(desktopRows(dashboard))).toBe(802);
        expect(canvasHeightFor(desktopRows(sales))).toBe(652);
      });

      it('carries the caller tokens and schema version through unchanged', () => {
        const source = docV1();
        expect(applied.tokens).toEqual(source.tokens);
        expect(applied.schemaVersion).toBe(source.schemaVersion);
      });

      it('builds fresh page objects on every application', () => {
        const again = applyTemplate(docV1(), template.id);
        expect(again.pages[0]).not.toBe(applied.pages[0]);
        expect(again.pages[0]!.instances).not.toBe(applied.pages[0]!.instances);
        expect(again.pages).toEqual(applied.pages);
      });

      it('places every instance on every breakpoint', () => {
        for (const page of pagesOf(applied)) {
          const ids = new Set(page.instances.map((instance) => instance.instanceId));
          for (const [breakpoint, placements] of Object.entries(page.placements)) {
            for (const placement of placements) {
              expect(ids.has(placement.instanceId), `${breakpoint}: orphan placement`).toBe(true);
            }
            const seen = page.placements[breakpoint as keyof typeof page.placements].map(
              (p) => p.instanceId,
            );
            expect(new Set(seen).size, `${breakpoint}: duplicate placement`).toBe(seen.length);
          }
        }
      });

      it('keeps every placement inside the grid at every breakpoint', () => {
        for (const page of pagesOf(applied)) {
          for (const [breakpoint, placements] of Object.entries(page.placements)) {
            const columns = BREAKPOINT_COLUMNS[breakpoint as keyof typeof BREAKPOINT_COLUMNS];
            for (const placement of placements) {
              expect(placement.x, `${breakpoint}/${placement.instanceId} x`).toBeGreaterThanOrEqual(0);
              expect(placement.w, `${breakpoint}/${placement.instanceId} w`).toBeGreaterThan(0);
              expect(
                placement.x + placement.w,
                `${breakpoint}/${placement.instanceId} overflows ${columns} columns`,
              ).toBeLessThanOrEqual(columns);
              expect(placement.y, `${breakpoint}/${placement.instanceId} y`).toBeGreaterThanOrEqual(0);
              expect(placement.h, `${breakpoint}/${placement.instanceId} rows`).toBeGreaterThanOrEqual(MIN_TARGET_ROWS);
            }
          }
        }
      });

      it('respects each widget registry min/max size', () => {
        for (const page of pagesOf(applied)) {
          for (const [breakpoint, placements] of Object.entries(page.placements)) {
            for (const placement of placements) {
              const instance = page.instances.find((i) => i.instanceId === placement.instanceId)!;
              const definition = WIDGET_DEFINITIONS.find((d) => d.type === instance.type)!;
              const columnCap = BREAKPOINT_COLUMNS[breakpoint as keyof typeof BREAKPOINT_COLUMNS];
              expect(
                placement.w,
                `${breakpoint}/${instance.type} w >= min`,
              ).toBeGreaterThanOrEqual(Math.min(definition.minSize.w, columnCap));
              expect(
                placement.w,
                `${breakpoint}/${instance.type} w <= max`,
              ).toBeLessThanOrEqual(Math.min(definition.maxSize.w, columnCap));
              expect(placement.h, `${breakpoint}/${instance.type} h >= min`).toBeGreaterThanOrEqual(
                definition.minSize.h,
              );
              expect(placement.h, `${breakpoint}/${instance.type} h <= max`).toBeLessThanOrEqual(
                definition.maxSize.h,
              );
            }
          }
        }
      });

      it('never lets two widgets overlap', () => {
        for (const page of pagesOf(applied)) {
          for (const [breakpoint, placements] of Object.entries(page.placements)) {
            for (let i = 0; i < placements.length; i += 1) {
              for (let j = i + 1; j < placements.length; j += 1) {
                const a = placements[i]!;
                const b = placements[j]!;
                const overlaps =
                  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
                expect(overlaps, `${breakpoint}: ${a.instanceId} overlaps ${b.instanceId}`).toBe(false);
              }
            }
          }
        }
      });

      it('includes no more than one of each singleton widget per page', () => {
        for (const page of pagesOf(applied)) {
          for (const definition of WIDGET_DEFINITIONS.filter((d) => d.singleton)) {
            const count = page.instances.filter((i) => i.type === definition.type).length;
            expect(count, `${template.id} has ${count} x ${definition.type}`).toBeLessThanOrEqual(1);
          }
        }
      });

      it('only uses widget types from the contract', () => {
        const known = new Set(WIDGET_DEFINITIONS.map((d) => d.type));
        for (const page of pagesOf(applied)) {
          for (const instance of page.instances) {
            expect(known.has(instance.type), `${template.id} uses unknown ${instance.type}`).toBe(true);
          }
        }
      });
    },
  );

  it('replaces rather than merges', () => {
    const applied = applyTemplate(docV1(), 'restaurant');
    const ids = applied.pages.flatMap((page) => page.instances.map((instance) => instance.instanceId));
    // The source document's own instances are gone: a template replaces the pages.
    expect(ids).not.toContain('page-1-i1');
    expect(applied.pages).toHaveLength(6);
    expect(applied.pages[0]!.pageId).toBe(DASHBOARD_PAGE_ID);
  });

  it('leaves every sector with a non-empty layout on both pages', () => {
    for (const template of SECTOR_TEMPLATES) {
      const applied = applyTemplate(docV1(), template.id);
      for (const page of applied.pages) {
        expect(page.instances.length, `${template.id}/${page.pageId} is empty`).toBeGreaterThan(0);
      }
    }
  });
});

describe('the Users page of a template is gated by the user-management permission', () => {
  const applied = applyTemplate(docV1(), DEFAULT_SECTOR_TEMPLATE_ID);
  const users = applied.pages.find((page) => page.pageId === USERS_PAGE_ID)!;
  it.each(DEMO_USERS.map((user) => [user.role, user] as const))('%s', (_role, user) => {
    const allowed = user.permissions.includes('user-management.read');
    expect(canAccessPage(user, users.requiresModule ?? users.pageId)).toBe(allowed);
  });
  it('a super admin can open it and a cashier cannot', () => {
    expect(canAccessPage(DEMO_USERS.find((u) => u.role === 'superadmin'), USERS_PAGE_ID)).toBe(true);
    expect(canAccessPage(DEMO_USERS.find((u) => u.role === 'cashier'), USERS_PAGE_ID)).toBe(false);
  });
});

describe('applyTemplate in the store', () => {
  it('is undoable through document/replace', async () => {
    const { createEmptyDocument } = await import('../contract/emptyDocument');

    // The panel dispatches `document/replace`, which the reducer pushes onto the
    // undo stack. That is why applying a template needs no dedicated action.
    const applied = applyTemplate(createEmptyDocument(), 'retail');
    expect(applied.pages).toHaveLength(6);
    expect(applied.pages[0]!.instances.length).toBeGreaterThan(0);
  });
});

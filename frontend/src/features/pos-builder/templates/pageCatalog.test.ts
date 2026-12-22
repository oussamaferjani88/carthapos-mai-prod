import { describe, expect, it } from 'vitest';

import { BREAKPOINT_COLUMNS } from '../contract/breakpoints';
import { createEmptyDocument } from '../contract/emptyDocument';
import { layoutDocumentSchema } from '../contract/layoutDocument';
import { isModuleSetAvailable } from '../registry/moduleIds';
import { MIN_TARGET_ROWS } from '../store/guardrails';
import { WIDGET_DEFINITIONS } from '../widgets/registry';
import {
  addEnabledCatalogPages,
  APPOINTMENTS_PAGE_ID,
  catalogEntryFor,
  CUSTOMERS_PAGE_ID,
  GIFT_CARDS_PAGE_ID,
  INVENTORY_PAGE_ID,
  KITCHEN_PAGE_ID,
  LOYALTY_PAGE_ID,
  MENU_PAGE_ID,
  PAGE_CATALOG,
  PAYMENT_ADVANCED_PAGE_ID,
  PRESCRIPTION_PAGE_ID,
  PRODUCTION_PAGE_ID,
  PROMOTIONS_PAGE_ID,
  SERVICES_PAGE_ID,
  SUPPLIERS_PAGE_ID,
  TABLES_PAGE_ID,
  TAKEAWAY_PAGE_ID,
  USER_MANAGEMENT_PAGE_ID,
  withEnabledCatalogPages,
} from './pageCatalog';
import {
  DASHBOARD_PAGE_ID,
  posPages,
  REPORTS_PAGE_ID,
  SALES_PAGE_ID,
  SETTINGS_PAGE_ID,
  STOCK_PAGE_ID,
  usersPageInstance,
} from './posPages';

describe('page catalog: identity', () => {
  it('has one entry per module-gated page shipped so far', () => {
    expect(PAGE_CATALOG.map((entry) => entry.pageId)).toEqual([
      TAKEAWAY_PAGE_ID,
      KITCHEN_PAGE_ID,
      TABLES_PAGE_ID,
      CUSTOMERS_PAGE_ID,
      LOYALTY_PAGE_ID,
      PROMOTIONS_PAGE_ID,
      MENU_PAGE_ID,
      APPOINTMENTS_PAGE_ID,
      SERVICES_PAGE_ID,
      PAYMENT_ADVANCED_PAGE_ID,
      GIFT_CARDS_PAGE_ID,
      SUPPLIERS_PAGE_ID,
      USER_MANAGEMENT_PAGE_ID,
      PRESCRIPTION_PAGE_ID,
      PRODUCTION_PAGE_ID,
      INVENTORY_PAGE_ID,
    ]);
  });

  it('never collides with a built-in reference page id', () => {
    const builtIn = new Set([DASHBOARD_PAGE_ID, SALES_PAGE_ID, STOCK_PAGE_ID, REPORTS_PAGE_ID, SETTINGS_PAGE_ID]);
    for (const entry of PAGE_CATALOG) {
      expect(builtIn.has(entry.pageId), `${entry.pageId} collides with a built-in page`).toBe(false);
    }
  });

  it('targets its own nav id and requires exactly one module', () => {
    for (const entry of PAGE_CATALOG) {
      expect(entry.requiresModule).toBe(entry.pageId);
      expect(entry.requiredModules.length).toBeGreaterThan(0);
    }
  });

  it('resolves by id, and returns undefined for a non-catalog id', () => {
    expect(catalogEntryFor(TABLES_PAGE_ID)?.pageId).toBe(TABLES_PAGE_ID);
    expect(catalogEntryFor('dashboard')).toBeUndefined();
    expect(catalogEntryFor('not-a-page')).toBeUndefined();
  });
});

describe('addEnabledCatalogPages: the only way a module page is ever added', () => {
  it('adds nothing when no module is enabled', () => {
    const pages = posPages();
    expect(addEnabledCatalogPages(pages, [])).toBe(pages);
  });

  it('adds the page for every enabled module that has one, in catalog order', () => {
    const added = addEnabledCatalogPages(posPages(), ['kitchen', 'takeaway']);
    const addedIds = added.map((page) => page.pageId);
    expect(addedIds).toEqual([
      DASHBOARD_PAGE_ID,
      SALES_PAGE_ID,
      STOCK_PAGE_ID,
      REPORTS_PAGE_ID,
      SETTINGS_PAGE_ID,
      'takeaway',
      'kitchen',
    ]);
  });

  it('never duplicates a page already present, even if its module is enabled', () => {
    const entry = catalogEntryFor(TABLES_PAGE_ID)!;
    const withTables = [...posPages(), entry.build()];
    const result = addEnabledCatalogPages(withTables, entry.requiredModules);
    expect(result).toBe(withTables);
    expect(result.filter((page) => page.pageId === TABLES_PAGE_ID)).toHaveLength(1);
  });

  it('adds no second « Utilisateurs » page when the Users page is already there', () => {
    const entry = catalogEntryFor(USER_MANAGEMENT_PAGE_ID)!;
    const withUsers = [...posPages(), usersPageInstance()];
    const result = addEnabledCatalogPages(withUsers, entry.requiredModules);
    expect(result).toBe(withUsers);
    expect(result.filter((page) => page.name === 'Utilisateurs')).toHaveLength(1);
    // Without the Users page, the module still brings its page.
    expect(addEnabledCatalogPages(posPages(), entry.requiredModules).map((page) => page.pageId)).toContain(
      USER_MANAGEMENT_PAGE_ID,
    );
  });

  it('never removes a page whose module is disabled', () => {
    const entry = catalogEntryFor(TABLES_PAGE_ID)!;
    const withTables = [...posPages(), entry.build()];
    expect(addEnabledCatalogPages(withTables, [])).toBe(withTables);
  });

  it('a saved design opens without the pages the POS no longer has, on a page that exists', () => {
    const old = (pageId: 'barcode' | 'quick-service') => ({ ...catalogEntryFor(TABLES_PAGE_ID)!.build(), pageId, name: pageId, requiredModules: [pageId] });
    const saved = { ...createEmptyDocument(), pages: [...posPages(), old('barcode'), old('quick-service')], activePageId: 'quick-service' };
    // The saved file itself is still read, not refused.
    expect(layoutDocumentSchema.safeParse(saved).success).toBe(true);
    const opened = withEnabledCatalogPages(saved, ['barcode', 'quick-service']);
    expect(opened.pages.map((page) => page.pageId)).toEqual(posPages().map((page) => page.pageId));
    expect(opened.activePageId).toBe(DASHBOARD_PAGE_ID);
  });

  it('withEnabledCatalogPages applies the same rule to a whole document', () => {
    const document = { ...createEmptyDocument(), pages: [...posPages()] };
    const reconciled = withEnabledCatalogPages(document, [TABLES_PAGE_ID]);
    expect(reconciled.pages.map((page) => page.pageId)).toContain(TABLES_PAGE_ID);
    // Only `pages` changes: tokens, schemaVersion and the rest travel through untouched.
    expect(reconciled.tokens).toBe(document.tokens);
    expect(withEnabledCatalogPages(document, [])).toBe(document);
  });
});

describe.each(PAGE_CATALOG.map((entry) => [entry.pageId, entry] as const))(
  'page catalog: %s invariants',
  (_id, entry) => {
    const page = entry.build();

    it('builds fresh pages, not a shared reference', () => {
      expect(entry.build()).not.toBe(page);
      expect(entry.build()).toEqual(page);
    });

    it('stamps its own requiredModules onto the built page', () => {
      expect(page.requiredModules).toEqual(entry.requiredModules);
    });

    it('produces a page that parses as a document', () => {
      const document = {
        ...createEmptyDocument(),
        pages: [page],
        activePageId: page.pageId,
      };
      const parsed = layoutDocumentSchema.safeParse(document);
      expect(parsed.success, parsed.error?.message ?? '').toBe(true);
    });

    it('never places a widget whose own module gate the page gate does not satisfy', () => {
      // The structural guard against the order-queue/kitchen mistake: a widget
      // dropped on this page must stay available whenever the PAGE's module is
      // enabled, or it would sit suspended on a page that is otherwise usable.
      for (const instance of page.instances) {
        const available = isModuleSetAvailable(instance.requiresModule, entry.requiredModules);
        expect(available, `${instance.type} needs a module ${entry.pageId} does not grant`).toBe(true);
      }
    });

    it('places every instance exactly once per breakpoint, inside the grid', () => {
      const ids = new Set(page.instances.map((instance) => instance.instanceId));
      for (const [breakpoint, placements] of Object.entries(page.placements)) {
        const columns = BREAKPOINT_COLUMNS[breakpoint as keyof typeof BREAKPOINT_COLUMNS];
        const seen = placements.map((placement) => placement.instanceId);
        expect(new Set(seen).size).toBe(seen.length);
        expect(seen.length).toBe(ids.size);
        for (const placement of placements) {
          expect(ids.has(placement.instanceId), `orphan placement ${placement.instanceId}`).toBe(true);
          expect(placement.x).toBeGreaterThanOrEqual(0);
          expect(placement.y).toBeGreaterThanOrEqual(0);
          expect(placement.x + placement.w).toBeLessThanOrEqual(columns);
          expect(placement.h).toBeGreaterThanOrEqual(MIN_TARGET_ROWS);
        }
      }
    });

    it('respects every widget registry min/max size on desktop', () => {
      for (const placement of page.placements.desktop) {
        const instance = page.instances.find((i) => i.instanceId === placement.instanceId)!;
        const definition = WIDGET_DEFINITIONS.find((d) => d.type === instance.type)!;
        expect(placement.w).toBeGreaterThanOrEqual(definition.minSize.w);
        expect(placement.w).toBeLessThanOrEqual(definition.maxSize.w);
        expect(placement.h).toBeGreaterThanOrEqual(definition.minSize.h);
        expect(placement.h).toBeLessThanOrEqual(definition.maxSize.h);
      }
    });

    it('never overlaps two widgets on desktop', () => {
      const placements = page.placements.desktop;
      for (let i = 0; i < placements.length; i += 1) {
        for (let j = i + 1; j < placements.length; j += 1) {
          const a = placements[i]!;
          const b = placements[j]!;
          const overlaps = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
          expect(overlaps, `${a.instanceId} overlaps ${b.instanceId}`).toBe(false);
        }
      }
    });
  },
);

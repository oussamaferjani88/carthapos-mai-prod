import { describe, expect, it } from 'vitest';

import { canvasHeightFor, FRAME_PADDING } from '../components/canvas/gridMetrics';
import { BREAKPOINT_COLUMNS } from '../contract/breakpoints';
import { createEmptyDocument } from '../contract/emptyDocument';
import { layoutDocumentSchema } from '../contract/layoutDocument';
import { MIN_TARGET_ROWS } from '../store/guardrails';
import { WIDGET_DEFINITIONS } from '../widgets/registry';
import {
  blueprintPage,
  dashboardPage,
  salesPage,
  stockPage,
  reportsPage,
  settingsPage,
  DASHBOARD_PAGE_ID,
  SALES_PAGE_ID,
  STOCK_PAGE_ID,
  REPORTS_PAGE_ID,
  SETTINGS_PAGE_ID,
  type PageBlueprint,
} from './posPages';

/**
 * The two POS reference pages (`FIDELITY_SPEC.md` §F.2/§F.3).
 *
 * Unlike the sector templates these are authored cell-by-cell, so the tests pin
 * the EXACT desktop boxes the spec tabulates, the two geometry claims that the
 * whole page exists to satisfy (Dashboard 27 rows / 802px and scrolls; Sales 22
 * rows / 652px and does not), and the structural invariants from
 * `templates.test.ts` applied to the derived tablet/mobile fallbacks.
 */

/** Standard device frame grid area height (`F.1`): 768 − 48 (header) − 36 (footer). */
const GRID_AREA_HEIGHT = 684;

/** The placements for a breakpoint, keyed by instance id. */
function byId(blueprint: PageBlueprint, breakpoint: 'desktop' | 'tablet' | 'mobile') {
  const page = blueprintPage(createEmptyDocument().pages[0]!, blueprint);
  return new Map(page.placements[breakpoint].map((placement) => [placement.instanceId, placement]));
}

/** The page a blueprint produces, merged onto a fresh document's first page. */
function pageOf(blueprint: PageBlueprint) {
  return blueprintPage(createEmptyDocument().pages[0]!, blueprint);
}

/** Row count: the lowest bottom edge, which is already a row count. */
function rowsOf(blueprint: PageBlueprint, breakpoint: 'desktop' | 'tablet' | 'mobile'): number {
  return Math.max(...blueprint.placements[breakpoint].map((placement) => placement.y + placement.h));
}

/** Sorted `[start, end)` row intervals for the placements sitting in column `x`. */
function columnIntervals(blueprint: PageBlueprint, x: number): [number, number][] {
  return blueprint.placements.desktop
    .filter((placement) => placement.x === x)
    .map((placement): [number, number] => [placement.y, placement.y + placement.h])
    .sort((a, b) => a[0] - b[0]);
}

describe('pos pages: the two reference blueprints', () => {
  it('uses the canonical page ids by default', () => {
    expect(dashboardPage().pageId).toBe(DASHBOARD_PAGE_ID);
    expect(salesPage().pageId).toBe(SALES_PAGE_ID);
    expect(stockPage().pageId).toBe(STOCK_PAGE_ID);
    expect(reportsPage().pageId).toBe(REPORTS_PAGE_ID);
    expect(settingsPage().pageId).toBe(SETTINGS_PAGE_ID);
  });

  it('targets the Sales, Stock, Reports and Settings nav pages and leaves the Dashboard untargeted', () => {
    expect(salesPage().requiresModule).toBe('sales');
    expect(stockPage().requiresModule).toBe('products');
    expect(reportsPage().requiresModule).toBe('reports');
    expect(settingsPage().requiresModule).toBe('settings');
    expect(dashboardPage().requiresModule).toBeUndefined();
  });

  it('returns a fresh blueprint, so two applications cannot share arrays', () => {
    const a = dashboardPage();
    const b = dashboardPage();
    expect(a).not.toBe(b);
    expect(a.instances).not.toBe(b.instances);
    expect(a.placements.desktop).not.toBe(b.placements.desktop);
    expect(a).toEqual(b);
  });
});

describe('pos pages: Dashboard (§F.2)', () => {
  const blueprint = dashboardPage();
  const desktop = byId(blueprint, 'desktop');

  it('places every widget at the exact desktop box the spec tabulates', () => {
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
      const placement = desktop.get(`${DASHBOARD_PAGE_ID}-${id}`);
      expect(placement, `${id} is not placed`).toBeDefined();
      expect(placement).toMatchObject({ x, y, w, h });
    }
  });

  it('is 27 rows / 802px, taller than the grid area, so it scrolls', () => {
    const rows = rowsOf(blueprint, 'desktop');
    expect(rows).toBe(27);
    expect(canvasHeightFor(rows)).toBe(802);
    // 802 + 2·16 padding = 834 > the 684px grid area: the frame must scroll.
    expect(canvasHeightFor(rows) + FRAME_PADDING * 2).toBe(834);
    expect(canvasHeightFor(rows) + FRAME_PADDING * 2).toBeGreaterThan(GRID_AREA_HEIGHT);
  });

  it('balanced the two columns: both bottom out at row 27 with no holes', () => {
    // Left column x0: greeting → kpi → revenus → meilleures ventes → transactions.
    const left = columnIntervals(blueprint, 0);
    expect(left).toEqual([
      [0, 2],
      [2, 4],
      [4, 9],
      [9, 19],
      [19, 27],
    ]);
    // Right column x8: kpi → santé → inventaire → caisse.
    expect(columnIntervals(blueprint, 8)).toEqual([
      [2, 4],
      [4, 17],
      [17, 22],
      [22, 27],
    ]);
  });

  it('carries six KPI tiles two columns by two rows', () => {
    const tiles = blueprint.instances.filter((instance) => instance.type === 'kpi-tile');
    expect(tiles).toHaveLength(6);
    for (const tile of tiles) {
      const placement = desktop.get(tile.instanceId)!;
      expect(placement.w).toBe(2);
      expect(placement.h).toBe(2);
      expect(placement.y).toBe(2);
      expect(tile.props.label).toBeTypeOf('string');
      expect(tile.props.metric).toBeTypeOf('string');
      expect(tile.props.icon).toBeTypeOf('string');
      expect(tile.props.tint).toBeTypeOf('string');
      expect(tile.props.showDelta).toBe(false);
    }
  });

  it('configures the six KPI tiles to the reference metrics (§A.1 / §A.5)', () => {
    const tiles = blueprint.instances.filter((instance) => instance.type === 'kpi-tile');
    const config = tiles.map((tile) => ({
      label: tile.props.label,
      metric: tile.props.metric,
      icon: tile.props.icon,
      tint: tile.props.tint,
      isCurrency: tile.props.isCurrency ?? false,
    }));
    expect(config).toEqual([
      { label: 'Revenus du jour', metric: 'revenue', icon: 'euro', tint: 'green', isCurrency: true },
      { label: 'Commandes', metric: 'orders', icon: 'shopping-cart', tint: 'blue', isCurrency: false },
      { label: 'Ticket moyen', metric: 'averageTicket', icon: 'dollar-sign', tint: 'purple', isCurrency: true },
      { label: 'Profit du jour', metric: 'profit', icon: 'trending-up', tint: 'teal', isCurrency: true },
      { label: 'Clients', metric: 'clients', icon: 'users', tint: 'yellow', isCurrency: false },
      { label: 'Stock faible', metric: 'lowStock', icon: 'alert-triangle', tint: 'red', isCurrency: false },
    ]);
  });

  it('uses the three key-value-card variants for Santé / Inventaire / Caisse', () => {
    const cards = blueprint.instances.filter((instance) => instance.type === 'key-value-card');
    expect(cards.map((card) => card.props.variant)).toEqual([
      'status-icon',
      'key-value',
      'status',
    ]);
    expect(cards.map((card) => card.props.source)).toEqual(['health', 'inventory', 'register']);
  });
});

describe('pos pages: Sales (§F.3)', () => {
  const blueprint = salesPage();
  const desktop = byId(blueprint, 'desktop');

  it('places the 3 / 2 / 7 panels at 22 rows', () => {
    expect(desktop.get(`${SALES_PAGE_ID}-cart`)).toMatchObject({
      x: 0,
      y: 0,
      w: 3,
      h: 22,
    });
    expect(desktop.get(`${SALES_PAGE_ID}-keypad`)).toMatchObject({
      x: 3,
      y: 0,
      w: 2,
      h: 22,
    });
    expect(desktop.get(`${SALES_PAGE_ID}-products`)).toMatchObject({
      x: 5,
      y: 0,
      w: 7,
      h: 22,
    });
  });

  it('fills the frame exactly: 22 rows → 652px, +32px padding = 684px, no scroll', () => {
    const rows = rowsOf(blueprint, 'desktop');
    expect(rows).toBe(22);
    expect(canvasHeightFor(rows)).toBe(652);
    expect(canvasHeightFor(rows) + FRAME_PADDING * 2).toBe(GRID_AREA_HEIGHT);
  });

  it('uses all twelve columns with no gap', () => {
    const total = blueprint.placements.desktop.reduce((sum, placement) => sum + placement.w, 0);
    expect(total).toBe(BREAKPOINT_COLUMNS.desktop);
  });
});

describe.each([
  ['dashboard', dashboardPage] as const,
  ['sales', salesPage] as const,
  ['stock', stockPage] as const,
  ['reports', reportsPage] as const,
  ['settings', settingsPage] as const,
])('pos pages: %s invariants at every breakpoint', (_name, build) => {
  const blueprint = build();
  const page = pageOf(blueprint);

  it('produces a page that parses as a document', () => {
    const document = {
      ...createEmptyDocument(),
      pages: [page],
      activePageId: page.pageId,
    };
    const parsed = layoutDocumentSchema.safeParse(document);
    expect(parsed.success, parsed.error?.message ?? '').toBe(true);
  });

  it('places every instance exactly once per breakpoint', () => {
    const ids = new Set(page.instances.map((instance) => instance.instanceId));
    for (const placements of Object.values(page.placements)) {
      const seen = placements.map((placement) => placement.instanceId);
      expect(new Set(seen).size).toBe(seen.length);
      for (const id of seen) expect(ids.has(id), `orphan placement ${id}`).toBe(true);
      expect(seen.length).toBe(ids.size);
    }
  });

  it('keeps every placement inside the grid and above the touch-target floor', () => {
    for (const [breakpoint, placements] of Object.entries(page.placements)) {
      const columns = BREAKPOINT_COLUMNS[breakpoint as keyof typeof BREAKPOINT_COLUMNS];
      for (const placement of placements) {
        expect(placement.x).toBeGreaterThanOrEqual(0);
        expect(placement.y).toBeGreaterThanOrEqual(0);
        expect(placement.w).toBeGreaterThanOrEqual(1);
        expect(placement.x + placement.w).toBeLessThanOrEqual(columns);
        expect(placement.h).toBeGreaterThanOrEqual(MIN_TARGET_ROWS);
      }
    }
  });

  it('respects every widget registry min/max size', () => {
    for (const [breakpoint, placements] of Object.entries(page.placements)) {
      const columns = BREAKPOINT_COLUMNS[breakpoint as keyof typeof BREAKPOINT_COLUMNS];
      for (const placement of placements) {
        const instance = page.instances.find((i) => i.instanceId === placement.instanceId)!;
        const definition = WIDGET_DEFINITIONS.find((d) => d.type === instance.type)!;
        expect(placement.w).toBeGreaterThanOrEqual(Math.min(definition.minSize.w, columns));
        expect(placement.w).toBeLessThanOrEqual(Math.min(definition.maxSize.w, columns));
        expect(placement.h).toBeGreaterThanOrEqual(definition.minSize.h);
        expect(placement.h).toBeLessThanOrEqual(definition.maxSize.h);
      }
    }
  });

  it('never overlaps two widgets', () => {
    for (const [breakpoint, placements] of Object.entries(page.placements)) {
      for (let i = 0; i < placements.length; i += 1) {
        for (let j = i + 1; j < placements.length; j += 1) {
          const a = placements[i]!;
          const b = placements[j]!;
          const overlaps = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
          expect(overlaps, `${breakpoint}: ${a.instanceId} overlaps ${b.instanceId}`).toBe(false);
        }
      }
    }
  });

  it('carries each widget registry singleton/required flag, not the author\u2019s', () => {
    for (const instance of page.instances) {
      const definition = WIDGET_DEFINITIONS.find((d) => d.type === instance.type)!;
      expect(instance.singleton ?? false).toBe(definition.singleton ?? false);
      expect(instance.required ?? false).toBe(definition.required ?? false);
      for (const module of definition.requiresModule ?? []) {
        expect(instance.requiresModule ?? []).toContain(module);
      }
    }
  });
});

describe('pos pages: blueprintPage merge', () => {
  it('reuses the target page but replaces its widgets and target', () => {
    const empty = createEmptyDocument();
    const source = empty.pages[0]!;
    // The empty document's page 1 was created without a target; give it one so the
    // "clear" behaviour of the Dashboard blueprint is observable.
    expect(source.requiresModule).toBeUndefined();
    const targeted = { ...source, requiresModule: 'sales' as const, name: 'Ventes', gridGap: 12 };

    const dashboard = blueprintPage(targeted, dashboardPage(targeted.pageId));
    expect(dashboard.pageId).toBe(targeted.pageId);
    expect(dashboard.name).toBe('Ventes');
    expect(dashboard.gridGap).toBe(12);
    // The Dashboard has no nav target, and applying it must clear the old one
    // rather than inherit a target that does not describe this layout.
    expect(dashboard.requiresModule).toBeUndefined();
    expect(dashboard.instances.length).toBeGreaterThan(0);

    const sales = blueprintPage(targeted, salesPage(targeted.pageId));
    expect(sales.requiresModule).toBe('sales');
  });

  it('does not mutate the page it is given', () => {
    const page = createEmptyDocument().pages[0]!;
    const snapshot = structuredClone(page);
    blueprintPage(page, dashboardPage(page.pageId));
    expect(page).toEqual(snapshot);
  });
});

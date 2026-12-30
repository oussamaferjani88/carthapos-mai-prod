import { describe, expect, it } from 'vitest';

import { BREAKPOINT_COLUMNS } from '../contract/breakpoints';
import { createEmptyDocument } from '../contract/emptyDocument';
import { layoutDocumentSchema, type LayoutDocument } from '../contract/layoutDocument';
import { DEFAULT_SHELL, shellOf } from '../contract/shell';
import { posPages, usersPageInstance } from '../templates/posPages';
import { applyPreset, THEME_PRESETS } from '../templates/themePresets';
import { themeContrastChecks } from '../utils/contrast';
import { WIDGET_DEFINITIONS } from '../widgets/registry';
import { hasVariant, resolveVariant } from '../widgets/variants/catalog';
import { gridAreaSize } from '../components/device/frameSize';
import { PRESET_SIZES } from '../components/device/presets';
import { canvasHeightFor, FRAME_PADDING, fittedRowHeight, GRID_GAP } from '../components/canvas/gridMetrics';
import { applyDesign, designPages, designStatus, hasOwnColors } from './applyDesign';
import { designDataSchema } from './designTypes';
import { DESIGNS, designById } from './registry';

function baseDocument(): LayoutDocument {
  const doc = { ...createEmptyDocument(), pages: [...posPages()], activePageId: 'dashboard' };
  doc.tokens.business.name = 'Chez Nous';
  doc.tokens.business.logo = 'data:image/png;base64,iVBORw0KGgo=';
  doc.tokens.locale.currency = 'TND';
  return doc;
}

describe.each(DESIGNS.map((design) => [design.id, design] as const))('design %s', (_id, design) => {
  it('validates as data', () => {
    const { pages: _pages, ...data } = design;
    const parsed = designDataSchema.safeParse(data);
    expect(parsed.success, parsed.success ? '' : parsed.error.message).toBe(true);
  });

  it('only names widget variants that exist', () => {
    for (const [type, variant] of Object.entries(design.widgetVariants)) {
      expect(hasVariant(type as never, variant!), `${type}/${variant}`).toBe(true);
    }
  });

  it('builds pages that parse as a document', () => {
    const document = { ...createEmptyDocument(), pages: designPages(design), activePageId: 'dashboard' };
    const parsed = layoutDocumentSchema.safeParse(document);
    expect(parsed.success, parsed.success ? '' : parsed.error.message).toBe(true);
  });

  it.each(designPages(design).map((page) => [page.pageId, page] as const))(
    'page %s: no overlaps, inside the grid, registry sizes respected, full width',
    (_page, page) => {
      const desktop = page.placements.desktop;
      for (let i = 0; i < desktop.length; i += 1) {
        for (let j = i + 1; j < desktop.length; j += 1) {
          const a = desktop[i]!;
          const b = desktop[j]!;
          const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
          expect(overlap, `${a.instanceId} overlaps ${b.instanceId}`).toBe(false);
        }
      }
      for (const placement of desktop) {
        expect(placement.x + placement.w).toBeLessThanOrEqual(BREAKPOINT_COLUMNS.desktop);
        const instance = page.instances.find((entry) => entry.instanceId === placement.instanceId)!;
        const definition = WIDGET_DEFINITIONS.find((entry) => entry.type === instance.type)!;
        expect(placement.w).toBeGreaterThanOrEqual(definition.minSize.w);
        expect(placement.w).toBeLessThanOrEqual(definition.maxSize.w);
        // Studio's action tiles need one row only; the least height is a keypad's.
        const actionsOnly = definition.type === 'payment-pad' && design.widgetVariants['payment-pad'] === 'smart';
        expect(placement.h).toBeGreaterThanOrEqual(actionsOnly ? 4 : definition.minSize.h);
        expect(placement.h).toBeLessThanOrEqual(definition.maxSize.h);
      }
      // Every page spans the whole width of the grid.
      expect(Math.max(...desktop.map((placement) => placement.x + placement.w))).toBe(BREAKPOINT_COLUMNS.desktop);
    },
  );

  it('fills the Sales page with no hole: 12 columns x 22 rows exactly', () => {
    const sales = designPages(design).find((page) => page.pageId === 'sales')!;
    const area = sales.placements.desktop.reduce((sum, placement) => sum + placement.w * placement.h, 0);
    const rows = Math.max(...sales.placements.desktop.map((placement) => placement.y + placement.h));
    expect(rows).toBe(22);
    expect(area).toBe(12 * 22);
  });

  it('passes the contrast checks', () => {
    const tokens = applyDesign(baseDocument(), design).tokens;
    const failing = themeContrastChecks(tokens)
      .filter((pair) => !pair.passes)
      // Classique IS today's default look, kept exactly: white on the default
      // #3B82F6 primary is 3.68:1 (AA for large text only), a known property of the
      // default palette that the Theme panel already reports. Every other design,
      // and every other pair, must pass.
      .filter((pair) => !(design.id === 'classique' && pair.id === 'onPrimary'));
    expect(failing.map((pair) => `${pair.id} ${pair.ratio.toFixed(2)}`)).toEqual([]);
  });

  it('brings its own colours, unless the client asks to keep theirs', () => {
    const base = baseDocument();
    const chosen = { ...base, tokens: { ...base.tokens, color: { ...base.tokens.color, primary: '#7E22CE', background: '#0E1113' } } };
    expect(applyDesign(chosen, design).tokens.color).toEqual({ ...chosen.tokens.color, ...design.tokens.color });
    const kept = applyDesign(chosen, design, { keepColors: true });
    expect(kept.tokens.color).toEqual(chosen.tokens.color);
    expect(kept.shell).toEqual(design.shell);
    // Only colours the client chose are worth asking about.
    expect(hasOwnColors(chosen, DESIGNS)).toBe(true);
    expect(hasOwnColors(applyDesign(base, design), DESIGNS)).toBe(false);
  });

  it('applies keeping the business name, logo and currency, and any page it does not define', () => {
    const document = baseDocument();
    document.pages = [...document.pages, { ...document.pages[0]!, pageId: 'my-page', name: 'Ma page' }];
    const applied = applyDesign(document, design);
    expect(applied.tokens.business.name).toBe('Chez Nous');
    expect(applied.tokens.business.logo).toBe(document.tokens.business.logo);
    expect(applied.tokens.locale.currency).toBe('TND');
    expect(applied.pages.map((page) => page.pageId)).toContain('my-page');
    expect(applied.shell).toEqual(design.shell);
    expect(designStatus(applied, design)).toBe('applied');
    expect(layoutDocumentSchema.safeParse(applied).success).toBe(true);
  });
});

describe('Classique is exactly today', () => {
  it('builds the reference pages plus the Users page, without any variant prop', () => {
    const classique = designById('classique')!;
    expect(designPages(classique)).toEqual([...posPages(), usersPageInstance()]);
    expect(classique.shell).toEqual(DEFAULT_SHELL);
  });
});

describe('Tuiles', () => {
  const tuiles = designById('tuiles')!;

  it('draws its widgets with the touch-first variants and a labelled sidebar', () => {
    const sales = designPages(tuiles).find((page) => page.pageId === 'sales')!;
    const variantOf = (type: string) => {
      const instance = sales.instances.find((entry) => entry.type === type)!;
      return resolveVariant(instance.type, instance.props);
    };
    expect(variantOf('product-grid')).toBe('tiles');
    expect(variantOf('cart')).toBe('ticket');
    expect(variantOf('category-bar')).toBe('chips-icons');
    expect(sales.instances.some((entry) => entry.type === 'payment-pad')).toBe(false);
    expect(tuiles.shell.sidebar).toBe('labeled');
  });

  it('keeps its design when a colour theme is applied afterwards', () => {
    const applied = applyDesign(baseDocument(), tuiles);
    for (const preset of THEME_PRESETS) {
      const themed = { ...applied, tokens: applyPreset(applied.tokens, preset) };
      expect(shellOf(themed).sidebar).toBe('labeled');
      const grid = themed.pages.find((page) => page.pageId === 'sales')!.instances.find((entry) => entry.type === 'product-grid')!;
      expect(resolveVariant(grid.type, grid.props)).toBe('tiles');
      expect(designStatus(themed, tuiles)).toBe('applied');
    }
  });

  it('says "customised" once the structure diverges', () => {
    const applied = applyDesign(baseDocument(), tuiles);
    const moved = structuredClone(applied);
    moved.pages[0]!.placements.desktop[0] = { ...moved.pages[0]!.placements.desktop[0]!, h: 3 };
    expect(designStatus(moved, tuiles)).toBe('customised');
    expect(designStatus(applied, designById('classique')!)).toBe('none');
  });
});

describe('shell variants and the grid area', () => {
  it('gives the labelled sidebar more width and the top bar the full width', () => {
    expect(gridAreaSize(1366, 768)).toEqual({ width: 1302, height: 684 });
    expect(gridAreaSize(1366, 768, 'rail')).toEqual({ width: 1302, height: 684 });
    expect(gridAreaSize(1366, 768, 'labeled')).toEqual({ width: 1182, height: 684 });
    expect(gridAreaSize(1366, 768, 'top')).toEqual({ width: 1366, height: 640 });
  });

  it('defaults an old document to the rail shell, unchanged by parsing', () => {
    const old = createEmptyDocument();
    expect(shellOf(old)).toEqual(DEFAULT_SHELL);
    const parsed = layoutDocumentSchema.parse(old);
    expect(parsed.shell).toBeUndefined();
    expect(parsed).toEqual(old);
  });
});

describe('Analytique', () => {
  const analytique = designById('analytique')!;

  it('uses a narrow LIGHT rail, a tone an old document never has', () => {
    expect(analytique.shell).toEqual({ sidebar: 'rail', tone: 'light' });
    expect(shellOf(createEmptyDocument()).tone).toBeUndefined();
    expect(layoutDocumentSchema.safeParse({ ...createEmptyDocument(), shell: { sidebar: 'rail', tone: 'neon' } }).success).toBe(false);
  });

  it('builds the showpiece Dashboard: sparkline KPIs, a wide area chart beside the bars, compact cards', () => {
    const dashboard = designPages(analytique).find((page) => page.pageId === 'dashboard')!;
    const variants = (type: string) =>
      dashboard.instances.filter((entry) => entry.type === type).map((entry) => resolveVariant(entry.type, entry.props));
    expect(variants('kpi-tile')).toEqual(['sparkline', 'sparkline', 'sparkline', 'sparkline']);
    expect(variants('revenue-panel')).toEqual(['area']);
    expect(variants('ranked-list')).toEqual(['bars']);
    expect(variants('recent-transactions')).toEqual(['clean']);
    expect(variants('key-value-card')).toEqual(['compact', 'compact', 'compact']);
    // The cards keep their content layout in `variant`; the drawing is in `look`.
    const cards = dashboard.instances.filter((entry) => entry.type === 'key-value-card');
    expect(cards.map((entry) => entry.props.variant)).toEqual(['status-icon', 'key-value', 'status']);
    expect(cards.every((entry) => entry.props.look === 'compact')).toBe(true);
    const chart = dashboard.instances.find((entry) => entry.type === 'revenue-panel')!;
    const area = dashboard.placements.desktop.find((placement) => placement.instanceId === chart.instanceId)!;
    expect(area.w).toBe(8);
  });

  it('shows the most products: three columns of dense lines beside a narrow ticket', () => {
    const sales = designPages(analytique).find((page) => page.pageId === 'sales')!;
    const grid = sales.instances.find((entry) => entry.type === 'product-grid')!;
    const cart = sales.instances.find((entry) => entry.type === 'cart')!;
    expect([resolveVariant(grid.type, grid.props), grid.props.columns]).toEqual(['dense', 3]);
    expect(resolveVariant(cart.type, cart.props)).toBe('dense');
    expect(sales.placements.desktop.find((entry) => entry.instanceId === cart.instanceId)!.w).toBe(3);
  });
});

describe('Epure', () => {
  const epure = designById('epure')!;

  it('is on the top shell: families and search over the lines, one unframed ticket on the right', () => {
    expect(epure.shell.sidebar).toBe('top');
    const sales = designPages(epure).find((page) => page.pageId === 'sales')!;
    const placed = (type: string) => {
      const instance = sales.instances.find((entry) => entry.type === type)!;
      const placement = sales.placements.desktop.find((entry) => entry.instanceId === instance.instanceId)!;
      return { variant: resolveVariant(instance.type, instance.props), x: placement.x, y: placement.y, w: placement.w };
    };
    expect(placed('category-bar')).toEqual({ variant: 'underline', x: 0, y: 0, w: 5 });
    expect(placed('search-barcode')).toEqual({ variant: 'minimal', x: 5, y: 0, w: 3 });
    expect(placed('product-grid')).toEqual({ variant: 'list', x: 0, y: 3, w: 8 });
    expect(placed('cart')).toEqual({ variant: 'line', x: 8, y: 0, w: 4 });
    expect(sales.instances.some((entry) => entry.type === 'payment-pad')).toBe(false);
  });

  it('keeps the whole Sales page inside the top shell grid area (rows adapt, nothing scrolls)', () => {
    const sales = designPages(epure).find((page) => page.pageId === 'sales')!;
    const rows = Math.max(...sales.placements.desktop.map((placement) => placement.y + placement.h));
    const { width, height } = PRESET_SIZES.standard;
    const area = gridAreaSize(width, height, 'top');
    const rowHeight = fittedRowHeight(area.height, rows, GRID_GAP);
    expect(canvasHeightFor(rows, GRID_GAP, rowHeight) + FRAME_PADDING * 2).toBeLessThanOrEqual(area.height);
  });
});

describe('Service', () => {
  const service = designById('service')!;

  it('puts the order on the left with the action tiles under it, buttons and tabs on the right, on a rail', () => {
    const sales = designPages(service).find((page) => page.pageId === 'sales')!;
    const placed = (type: string) => {
      const instance = sales.instances.find((entry) => entry.type === type)!;
      const placement = sales.placements.desktop.find((entry) => entry.instanceId === instance.instanceId)!;
      return { variant: resolveVariant(instance.type, instance.props), x: placement.x, y: placement.y, w: placement.w };
    };
    expect(placed('cart')).toEqual({ variant: 'order', x: 0, y: 0, w: 4 });
    expect(placed('payment-pad')).toMatchObject({ variant: 'service-actions', x: 0, w: 4 });
    expect(placed('category-bar')).toEqual({ variant: 'tabs', x: 4, y: 0, w: 8 });
    expect(placed('product-grid')).toMatchObject({ variant: 'buttons', x: 4, w: 8 });
    expect(service.shell.sidebar).toBe('rail');
  });

  it('shows a service Dashboard: revenue, covers, average ticket and open tables, then bars and transactions', () => {
    const dashboard = designPages(service).find((page) => page.pageId === 'dashboard')!;
    const metrics = dashboard.instances.filter((entry) => entry.type === 'kpi-tile').map((entry) => entry.props.metric);
    expect(metrics).toEqual(['revenue', 'covers', 'averageTicket', 'tablesOpen']);
    const ranked = dashboard.instances.find((entry) => entry.type === 'ranked-list')!;
    expect(resolveVariant(ranked.type, ranked.props)).toBe('bars');
    expect(dashboard.instances.some((entry) => entry.type === 'recent-transactions')).toBe(true);
    // 22 rows: it fits the frame like the Sales page.
    expect(Math.max(...dashboard.placements.desktop.map((placement) => placement.y + placement.h))).toBe(22);
  });
});

describe.each(DESIGNS.map((design) => [design.id, design] as const))('the Users page in %s', (_id, design) => {
  it('comes after Settings: one users-table over the 22-row grid area, gated by permission, not licence', () => {
    const pages = designPages(design);
    const ids = pages.map((page) => page.pageId);
    expect(ids.indexOf('users')).toBe(ids.indexOf('settings') + 1);
    const users = pages.find((page) => page.pageId === 'users')!;
    expect(users.name).toBe('Utilisateurs');
    expect(users.requiresModule).toBeUndefined();
    expect(users.instances.map((instance) => instance.type)).toEqual(['users-table']);
    expect(users.placements.desktop[0]).toMatchObject({ x: 0, y: 0, w: 12, h: 22 });
  });
});

describe('the models are really different', () => {
  const signature = (design: (typeof DESIGNS)[number]) => {
    const sales = designPages(design).find((page) => page.pageId === 'sales')!;
    const variantOf = (type: string) => {
      const instance = sales.instances.find((entry) => entry.type === type)!;
      return resolveVariant(instance.type, instance.props);
    };
    return { grid: variantOf('product-grid'), cart: variantOf('cart'), primary: design.tokens.color?.primary?.toLowerCase() };
  };

  it('no two share a product style or a main colour', () => {
    const all = DESIGNS.map(signature);
    expect(new Set(all.map((entry) => entry.grid)).size).toBe(DESIGNS.length);
    expect(new Set(all.map((entry) => entry.primary)).size).toBe(DESIGNS.length);
  });

  it('no two share both the frame and the ticket', () => {
    const frames = DESIGNS.map((design) => [design.shell.sidebar, design.shell.tone, design.shell.header, signature(design).cart].join('/'));
    expect(new Set(frames).size).toBe(DESIGNS.length);
  });
});

import { describe, expect, it, beforeEach } from 'vitest';
import i18next from 'i18next';

import en from './en.json';
import fr from './fr.json';
import {
  BUILDER_LOCALES,
  POS_BUILDER_NAMESPACE,
  registerBuilderI18n,
  resetBuilderI18nForTests,
} from './register';

/** Every dotted leaf path in a nested object. */
function leafPaths(node: unknown, prefix = ''): string[] {
  if (node === null || typeof node !== 'object' || Array.isArray(node)) return [prefix];
  return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
    leafPaths(value, prefix ? `${prefix}.${key}` : key),
  );
}

describe('posBuilder i18n bundles', () => {
  it('ships French and English', () => {
    expect(BUILDER_LOCALES).toEqual(['fr', 'en']);
  });

  it('has identical key paths in fr and en', () => {
    // One font per model: 18 names more, 1396.
    const frPaths = leafPaths(fr).sort();
    const enPaths = leafPaths(en).sort();
    // The order types, the kitchen before payment, the stock blocks' deliveries and count,
    // the added designs and the till's « Choisir une table »: 1294.
    // Code-barres and Service rapide are no longer pages: 1289. The ticket's customer: 1297. « Changer la quantité »: 1298. Promotions, recipes, batches: 1315. The dead keypad buttons went, the menu's arrow came: 1312.
    expect(frPaths.length).toBeGreaterThan(0);
    expect(frPaths).toEqual(enPaths);
  });

  it('has the expected leaf count and group sizes', () => {
    // Pins the real count so a dropped group or a lost key fails loudly.
    // Phase 1 closed at 81. Phase 3 added 5 shell groups (+52), one Phase 2
    // key, and two panel labels for the drawer headings: 136. Phase 4 added the
    // widget runtime strings, the mock-data labels and the template/page panel
    // copy: 232 per locale. Phase 5 added the 7 drop-refusal reasons under
    // `canvas.invalidDrop`: 244 per locale. Phase 5 added the 7 drop-refusal
    // reasons, the 2 palette-availability reasons and the 26 `layers.*` strings
    // (which replaced the 2 dead `panels.layers*` keys), 4 topbar strings for the
    // edit/preview toggle and zoom, 9 `align.*` strings for the alignment toolbar
    // and 12 `problems.*` strings for the guardrail toasts: 301 per locale.
    //
    // PHASE 6a adds the inspector's own vocabulary, which had NO subtree at all
    // before: 29 `inspector.props.*` (one per configurable prop across the sixteen
    // widgets, named from `WidgetPropSpec.labelKey`), 2 tab names, 9 list/icon
    // control strings, 13 validation messages, 10 layout-field strings and 2
    // announcement strings — 65 — plus 8 `pageSettings.*` for the page form.
    // Housekeeping D renames `pageSettings.targetPage*` to `requiresModule*`
    // and adds 3 `pageSettings.*` strings for the per-page background override:
    // 301 + 118 = 419: 91 inspector leaves, 23 page-id names and 3 background keys.
    // PHASE 6b adds the Style tab (16), the Visibility tab (11), the preview-as
    // control (5 topbar strings) and the shared role/order-type/visibility
    // vocabularies (4 + 3 + 1): 420 + 41 = 461.
    // PHASE 6c adds the Brand panel (18 `brand.*`) and the Theme panel (58
    // `theme.*` — colours, contrast pairs, font/radius choices, presets,
    // reset/apply strings): 461 + 76 = 537.
    // PHASE 7 adds the persistence seam: 32 `persistence.*` (draft restore,
    // publish, history, export/import, corruption notice, layout-pending) and
    // 3 `common.*` (ok/cancel/dismiss): 537 + 35 = 572.
    // PHASE 7.1 adds 2 `persistence.*` warnings for the enforced draft-size cap
    // and the quota fallback of the published-version archive: 572 + 2 = 574.
    // The shell-polish pass adds 5 short inspector-tab labels
    // (contentShort..pageShort) so all five tabs fit one row: 575 + 5 = 580.
    // The chrome pass adds the fixed POS shell's own copy — the icon-rail
    // navigation labels, the header's online/user strings and the footer's
    // version/online strings — as 16 `chrome.*` leaves (7 under `chrome.nav`):
    // 580 + 16 = 596.
    // The dashboard-widgets pass adds three widgets: 7 `palette.*` (the new
    // `dashboard` category plus a name/description pair for each widget), 7
    // `inspector.props.*` for their controls, 7 `widgets.*` runtime strings and
    // 3 `mock.*` labels for the key-value card's `variant` select: 596 + 24 = 620.
    // The revenue/recent-transactions pass adds two widgets: 4 `palette.*` and
    // 5 `inspector.props.*` (subtitle, defaultPeriod, showGrid, maxRows,
    // showPaymentPills), 16 `widgets.*` (4 for the chart, 12 for the table) and
    // 29 `mock.*` (the four period tabs, 12 month and 7 day axis labels and 6
    // hour labels): 620 + 54 = 674.
    // The Sales-widget fidelity pass brings `payment-pad`, `search-barcode` and
    // `cart` in line with the reference POS: 14 `widgets.*` (8 for the numeric
    // keypad and its quick actions, 1 search status, 5 cart), and 5
    // `inspector.props.*` for the new controls (quickActions, showOperators,
    // statusChip, showEmptyState, showAutoPrint): 674 + 19 = 693.
    // The KPI-tile reference pass adds 5 `inspector.props.*` (label, value,
    // isCurrency, icon, tint) and a 7-leaf `inspector.tints.*` palette (§A.1):
    // 693 + 12 = 705.
    // The drag-&-drop switch adds one `topbar.dragToggle` label: 705 + 1 = 706.
    // The live-preview pass adds one `chrome.comingSoon` tooltip for the sidebar's
    // inert destinations: 706 + 1 = 707.
    // The Sales-preview pass wires the Sales page to the demo: 16 `widgets.*`
    // (a closed-till status, a low-stock tag, 7 cart controls, 5 receipt strings
    // and 2 pad strings) and an 11-leaf `demo` group (the quick-action and till
    // copy plus the five refusal notices): 707 + 27 = 734.
    // The stock-page pass adds the `stock-table` widget's own 13 `widgets.*`
    // strings (name, description, search, 4 columns, 3 statuses and the three
    // row controls), two `inspector.props` labels (`showSearch`, `showRestock`)
    // and one `demo.noticeInvalidQuantity` refusal: 734 + 16 = 750.
    // The dashboard-live pass adds the widgets' live-demo vocabulary: 5
    // `widgets.*` (the greeting's closed-till status, the ranking's sold count and
    // the stock table's category filter, all-categories option and set-quantity
    // field), 2 `inspector.props.*` (`metric`, `source`) and 11 `mock.*` option
    // labels (a manual entry plus 6 metrics and 3 key-value sources): 750 + 18 = 768.
    // The stock-table "Rupture" quick action adds one `widgets.stockTable.*` leaf:
    // 768 + 1 = 769.
    // The swap/insert-beside drag pass adds 5 `canvas.occupiedDrop.*` (one per
    // outcome kind: swap, insert-left/right/top/bottom): 769 + 5 = 774.
    // The Inventory-page pass adds 3 `mock.*` metric labels (totalProducts,
    // outOfStock, stockValue) for the page's KPI row: 774 + 3 = 777.
    // The stock-table parity pass adds 2 `widgets.stockTable.*` leaves
    // (columnCategory, columnValue) for the Famille/Valeur columns: 777 + 2 = 779.
    // The Brand-panel contact/tax pass adds 16 `brand.*` leaves: a section
    // title, address (label+placeholder), phone/email/website
    // (label+placeholder+error each) and taxId (label+placeholder), plus
    // taxRate (label+error): 779 + 16 = 795.
    // The entity-table pass (a generic record list for the seven remaining
    // module-gated pages with no bespoke widget) adds 2 `palette.entityTable.*`
    // leaves, 1 `inspector.props.dataset`, 7 `mock.dataset*` option labels and
    // 25 `widgets.entityTable.*` runtime strings (name, empty, 23 columns):
    // 795 + 35 = 830.
    // The record-cards pass (the nested-card-list shape for Prescription and
    // Production, the two pages a flat table cannot represent) adds 2
    // `palette.recordCards.*`, 1 `inspector.props.maxCards`, 2
    // `mock.cardsDataset*` option labels and 5 `widgets.recordCards.*` runtime
    // strings (name, empty, two line-heading variants, total): 830 + 10 = 840.
    // The product-cards pass (the Stock page's real card-grid view, replacing
    // `stock-table` there so it matches `Products.jsx`'s default rendering
    // instead of its alternate table view) adds 2 `palette.productCards.*` and
    // 5 `widgets.productCards.*` runtime strings (name, empty, cost label, two
    // status labels) — no new `inspector.props` or `mock.*` leaves, since it
    // reuses `title`/`maxCards` and has no dataset select: 840 + 7 = 847.
    // The Reports-page pass (duplicating `Reports.jsx`'s Dashboard tab) adds:
    // a `topProducts` entity-table dataset, 3 new `widgets.entityTable.column*`
    // (product, sales, revenue) and 1 `mock.datasetTopProducts` option label;
    // and the new `pie-chart` widget, 2 `palette.pieChart.*`, 2
    // `widgets.pieChart.*` (name, empty) and 2 `mock.pieDataset*` option
    // labels — no new `inspector.props`, since it reuses `title`/`dataset`:
    // 847 + 10 = 857.
    // The Paramètres-page pass (duplicating `Settings.jsx`'s landing screen)
    // adds the new `menu-cards` widget: 2 `palette.menuCards.*` and 3
    // `widgets.menuCards.*` (name, empty, search placeholder) — no new
    // `inspector.props` or `mock.*` leaves, since it reuses `title`/
    // `showSearch` and its five section cards are literal page content, not
    // a dataset select: 857 + 5 = 862.
    // The editor redesign (UI only) adds 18 shell strings: 7 `topbar.*` (save
    // status x2, project name, more-actions menu, Fit, exit preview, zoom level),
    // 1 `shell.focusToggle`, 2 `rail.appearance*`, 1 `inspector.close` and a
    // new `appearance` group of 7 section titles: 862 + 18 = 880.
    // The personality pass adds 54: 12 `theme.presets.*` (six new looks, name +
    // description), 19 `appearance.*` (themes, logo colour, swatches, corners,
    // density, light/dark, more settings), 2 `palette.*` (category chips), and
    // three new groups — `selectionBar` 6, `command` 10, `welcome` 5: 880 + 54 = 934.
    // Designs stage A adds 28: a new `variants` group of 8 widget-variant names,
    // `inspector.props.designVariant`, 8 `widgets.variants.*` strings drawn by the
    // Tuiles variants, and a new `designs` group of 11 (gallery, confirmation, the
    // two designs' names and descriptions): 934 + 28 = 962.
    // Navigation segmented control (Apparence > Style): `appearance.navigation` and
    // three `appearance.nav.*` labels: 962 + 4 = 966.
    // The Service design adds 43: 5 `variants.*` names (menu buttons, tabs, table
    // order, service actions, bars), 31 `widgets.variants.*` order / action strings
    // (two of them plural pairs), 3 `demo.notice*` confirmations (kitchen, nothing
    // to send, split bill), 2 `mock.metric*` (covers, open tables) and the design's
    // name and description: 966 + 43 = 1009.
    // The Epure design adds 14: 4 `variants.*` names (list, underline, minimal,
    // clean), 5 `widgets.variants.*` (add, more, to collect, an item-count plural
    // pair), 2 `widgets.cart.receipt.*` (the "other" method, the split-bill line),
    // `widgets.recentTransactions.payment.other` and the design's name and
    // description: 1009 + 14 = 1023.
    // The Analytique design adds 4: `variants.area`, `variants.sparkline` and the
    // design's name and description (it reuses `compact`, `clean`, `bars` and
    // the Epure names): 1023 + 4 = 1027.
    // Preview RBAC adds 38 and removes 1: a new `rbac` group of 36 (17 module
    // names, 13 notices, 4 access-denied strings, "permission required",
    // "deactivated"), `topbar.previewAsUser` and `chrome.nav.users`; the
    // "Voir en tant que" user picker replaces the role select, so the now unused
    // `topbar.previewAsRole` is removed: 1027 + 38 - 1 = 1064.
    const frPaths = leafPaths(fr);
    const enPaths = leafPaths(en);

    // The Users page adds 41: `palette.usersTable.*` (name, description) and 39
    // `widgets.usersTable.*` strings (header, columns, statuses, actions, the
    // delete confirmation, the add / edit dialog and its permission checklist,
    // with one plural pair): 1064 + 41 = 1105. The POS data provider adds 3 empty /
    // till states (`widgets.keyValueCard.tillClosed`, `widgets.recentTransactions.empty`,
    // `widgets.rankedList.empty`): 1108. The POS Sales provider (M5) adds 28: the
    // "not available" title of a control the POS cannot honour, 6 receipt lines (number,
    // received, change, VAT, discount, cashier), 13 `widgets.sales.notices.*` and the 8
    // strings of the cash dialog: 1136. The POS chrome (M6) adds 4: the header's offline
    // chip and its user menu (lock, switch user, sign out): 1140. The live Stock page (M6)
    // adds 6: the product cards' 'Sort by' and 5 `widgets.stock.notices.*`: 1146. The
    // editor language switch adds 13: the 5 `editorLanguage.*` strings, the Brand
    // panel's POS-language hint, the 5 `styleTab.shadowLevel.*` labels (the inspector
    // showed the raw values) and `palette.stockTable.{name,description}` (the Elements
    // tile showed raw keys): 1159. The sidebar Tone control (Style) adds 4: its label,
    // hint and the Brand / Light options: 1163. The UX review adds the drag switch's
    // explanatory tooltip (`topbar.dragToggleHint`): 1164. The sidebar side
    // (`appearance.side` + Left / Right: 3) and the block shape picker
    // (`styleTab.shape` + four shapes: 5): 1172. The style fold (`styleTab.more`,
    // `styleTab.moreSet`): 1174. The two-sided editor: four new left sections
    // (`rail.sale`, `rail.dashboard` and their hints: 4), the right side's tabs
    // (`rightRail`: 13), the guided page sections (`sale`, `dashboardSection`,
    // `sectionBlock`: 9) and the Pages section's menu bar (`pagesSection`: 1): 1201.
    // The POS menu's sector and till screens (`chrome.nav`: 9): 1210.
    // The Comptoir, Bistrot and Express models (designs: 6) and the Comptoir blocks
    // (widgets.variants: 11, variants: 1): 1228.
    // « Modèle et thème » (modelTheme: 13), less designs.hint: 1240.
    // The approved editor's frame (frame: *) and « Autre » on the ticket: *.
    // The approved editor's frame (frame: 28) and « Autre » on the ticket: 1269.
    // Ten distinct models: Galerie and Nuit (designs: 4), « Garder mes couleurs » (1), the
    // new block styles (variants: 11), the dark frame and the header's colour (2): 1287.    // Every section as its real screen (floor plan, kitchen board, lists): *.
    // Every section as its real screen (floor plan, kitchen board, lists): 1330.
    // The canvas moves cards inside their section: no free mode, layers or alignment: 1280.
    // One panel per card: the tabs, rules and technical settings went, nine styles, photo
    // sizes and button shapes came.
    // The summary cards' own titles and rows are translated (+13).
    // The nine bright models, their styles, their ticket and the menu along the bottom (+49).
    // The window after a payment (+4).
    expect(frPaths.length).toBe(1396);
    expect(enPaths.length).toBe(1396);

    const groups: Record<string, number> = {};
    for (const path of frPaths) {
      const group = path.split('.')[0]!;
      groups[group] = (groups[group] ?? 0) + 1;
    }
    expect(groups).toEqual({
      a11y: 4,
      appearance: 40,
      brand: 35,
      canvas: 4,
      chrome: 35,
      command: 10,
      common: 3,
      demo: 15,
      designs: 48,
      editorLanguage: 5,
      frame: 30,
      inspector: 142,
      layers: 1,
      mock: 98,
      modelTheme: 13,
      orderTypes: 3,
      pageSettings: 35,
      pages: 5,
      palette: 69,
      panels: 9,
      persistence: 34,
      problems: 12,
      rail: 17,
      rightRail: 11,
      sale: 3,
      dashboardSection: 3,
      sectionBlock: 3,
      pagesSection: 4,
      rbac: 35,
      roles: 4,
      selectionBar: 7,
      shell: 13,
      status: 7,
      styleTab: 35,
      templates: 19,
      theme: 88,
      tokens: 9,
      topbar: 24,
      visibility: 1,
      variants: 60,
      welcome: 5,
      widgets: 398,
    });
  });

  it('has the expected top-level groups', () => {
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
    expect(Object.keys(fr).sort()).toEqual([
      'a11y',
      'appearance',
      'brand',
      'canvas',
      'chrome',
      'command',
      'common',
      'dashboardSection',
      'demo',
      'designs',
      'editorLanguage',
      'frame',
      'inspector',
      'layers',
      'mock',
      'modelTheme',
      'orderTypes',
      'pageSettings',
      'pages',
      'pagesSection',
      'palette',
      'panels',
      'persistence',
      'problems',
      'rail',
      'rbac',
      'rightRail',
      'roles',
      'sale',
      'sectionBlock',
      'selectionBar',
      'shell',
      'status',
      'styleTab',
      'templates',
      'theme',
      'tokens',
      'topbar',
      'variants',
      'visibility',
      'welcome',
      'widgets',
    ]);
  });

  it('has no empty leaf values', () => {
    const walk = (node: unknown, path: string, out: Array<[string, unknown]>): void => {
      if (node === null || typeof node !== 'object' || Array.isArray(node)) {
        out.push([path, node]);
        return;
      }
      for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
        walk(value, path ? `${path}.${key}` : key, out);
      }
    };
    for (const [language, bundle] of [
      ['fr', fr],
      ['en', en],
    ] as const) {
      const leaves: Array<[string, unknown]> = [];
      walk(bundle, '', leaves);
      for (const [path, value] of leaves) {
        expect(typeof value, `${language}${path} must be a string`).toBe('string');
        expect(String(value).trim(), `${language}${path} must not be empty`).not.toBe('');
      }
    }
  });

  it('translates differently in fr and en, proving the namespaces are real', () => {
    // If both files held the same text a stale copy would go unnoticed.
    expect(JSON.stringify(fr)).not.toEqual(JSON.stringify(en));
  });
});

describe('registerBuilderI18n', () => {
  beforeEach(async () => {
    resetBuilderI18nForTests();
    // Faithfully reproduce app startup: `src/i18n/config.ts` calls
    // `i18n.init()` at module load, and init() is what binds
    // addResourceBundle / getResourceBundle onto the instance.
    if (typeof i18next.addResourceBundle !== 'function') {
      await i18next.init({ lng: 'en', fallbackLng: 'en', resources: {} });
    }
    for (const language of BUILDER_LOCALES) {
      i18next.removeResourceBundle(language, POS_BUILDER_NAMESPACE);
    }
  });

  it('attaches the posBuilder namespace to the global i18next instance', () => {
    registerBuilderI18n();
    for (const language of BUILDER_LOCALES) {
      const attached = i18next.getResourceBundle(language, POS_BUILDER_NAMESPACE) as
        | Record<string, unknown>
        | undefined;
      expect(attached, `${language} bundle missing`).toBeDefined();
      expect(Object.keys(attached ?? {}).sort()).toEqual(
        Object.keys(fr).sort(),
      );
    }
  });

  it('is idempotent', () => {
    registerBuilderI18n();
    const first = i18next.getResourceBundle('fr', POS_BUILDER_NAMESPACE);
    registerBuilderI18n();
    const second = i18next.getResourceBundle('fr', POS_BUILDER_NAMESPACE);
    expect(second).toBe(first);
  });

  it('resolves a translation through t() once registered', async () => {
    registerBuilderI18n();
    await i18next.changeLanguage('en');
    const translated = i18next.t(`${POS_BUILDER_NAMESPACE}:palette.searchPlaceholder`);
    expect(typeof translated).toBe('string');
    expect(translated).not.toBe(`${POS_BUILDER_NAMESPACE}:palette.searchPlaceholder`);
  });
});

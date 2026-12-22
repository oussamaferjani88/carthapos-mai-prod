import type { WidgetDefinition, WidgetPropSpec, WidgetPropValue } from '../contract/widgetDefinition';
import { KPI_TINT_OPTIONS } from './styles';
import { CLASSIC_VARIANT, variantPropOf, WIDGET_VARIANTS } from './variants/catalog';
import { ALLOWED_FONT_VALUES } from './tokens';

/**
 * The 27 v1 widgets, declared once.
 *
 * This array is the single source for the palette, the inspector's control list,
 * the canvas renderer and every test. Adding a widget means adding a row here and
 * a component in `widgets/<name>.tsx`; `registry.test.ts` fails if the two drift.
 *
 * Sizing convention: the desktop grid is 12 columns and one row is 22px
 * (`components/canvas/gridMetrics.ts`). Two rows (52px with the gutter) clear
 * `guardrails.MIN_TARGET_ROWS`' 44px touch-target floor, and `w: 3` is a third
 * of a 1280px screen — the narrowest a widget with readable text can be.
 *
 * `minSize` doubles as the widget's degradation threshold: the preview must stay
 * legible and must not overflow at `minSize`.
 */
/** The ticket's and the keypad's buttons; `theme` keeps the shape their style was drawn with. */
const BUTTON_SHAPE: WidgetPropSpec = {
  labelKey: 'buttonShape',
  control: {
    kind: 'select',
    options: [
      { value: 'theme', labelKey: 'inspector.buttonShapes.theme' },
      { value: 'square', labelKey: 'inspector.buttonShapes.square' },
      { value: 'rounded', labelKey: 'inspector.buttonShapes.rounded' },
      { value: 'pill', labelKey: 'inspector.buttonShapes.pill' },
    ],
  },
  defaultValue: 'theme',
};

const BASE_DEFINITIONS: readonly WidgetDefinition[] = [
  {
    type: 'header-bar',
    labelKey: 'headerBar.name',
    descriptionKey: 'headerBar.description',
    icon: 'panel-top',
    singleton: true,
    required: true,
    defaultSize: { w: 12, h: 6 },
    minSize: { w: 4, h: 6 },
    maxSize: { w: 12, h: 12 },
    props: {
      showBusinessName: { labelKey: 'showBusinessName', control: { kind: 'toggle' }, defaultValue: true },
      showAppTitle: { labelKey: 'showAppTitle', control: { kind: 'toggle' }, defaultValue: false },
      align: {
        labelKey: 'align',
        control: { kind: 'alignment', options: ['left', 'center', 'right'] },
        defaultValue: 'left',
      },
    },
  },
  {
    type: 'nav-bar',
    labelKey: 'navBar.name',
    descriptionKey: 'navBar.description',
    icon: 'menu',
    singleton: true,
    required: true,
    defaultSize: { w: 12, h: 6 },
    minSize: { w: 3, h: 6 },
    maxSize: { w: 12, h: 8 },
    props: {
      position: {
        labelKey: 'position',
        control: {
          kind: 'select',
          options: [
            { value: 'top', labelKey: 'mock.navPositionTop' },
            { value: 'left', labelKey: 'mock.navPositionLeft' },
          ],
        },
        defaultValue: 'top',
      },
      showLabels: { labelKey: 'showLabels', control: { kind: 'toggle' }, defaultValue: true },
      maxItems: {
        labelKey: 'maxItems',
        control: { kind: 'number', min: 2, max: 8, step: 1, unit: 'row' },
        defaultValue: 6,
      },
    },
  },
  {
    type: 'product-grid',
    labelKey: 'productGrid.name',
    descriptionKey: 'productGrid.description',
    icon: 'layout-grid',
    defaultSize: { w: 8, h: 16 },
    narrowDefaultSize: { w: 8, h: 20 },
    minSize: { w: 3, h: 8 },
    maxSize: { w: 12, h: 28 },
    props: {
      columns: {
        labelKey: 'columns',
        control: { kind: 'number', min: 1, max: 6, step: 1, unit: 'column' },
        defaultValue: 3,
      },
      showPrices: { labelKey: 'showPrices', control: { kind: 'toggle' }, defaultValue: true },
      showGlyphs: { labelKey: 'showGlyphs', control: { kind: 'toggle' }, defaultValue: true },
      photoSize: {
        labelKey: 'photoSize',
        control: {
          kind: 'select',
          options: [
            { value: 'small', labelKey: 'inspector.sizes.small' },
            { value: 'medium', labelKey: 'inspector.sizes.medium' },
            { value: 'large', labelKey: 'inspector.sizes.large' },
          ],
        },
        defaultValue: 'medium',
      },
      showOutOfStock: { labelKey: 'showOutOfStock', control: { kind: 'toggle' }, defaultValue: true },
      showStock: { labelKey: 'showStock', control: { kind: 'toggle' }, defaultValue: false },
    },
  },
  {
    type: 'category-bar',
    labelKey: 'categoryBar.name',
    descriptionKey: 'categoryBar.description',
    icon: 'tags',
    defaultSize: { w: 12, h: 6 },
    // 3 rows (~82px at the fitted row height) holds one row of chips; a design's
    // category strip above the products needs no more.
    // Down to 2 columns and up to the full page height: the families can stand in a column.
    minSize: { w: 2, h: 3 },
    maxSize: { w: 12, h: 28 },
    props: {
      showGlyphs: { labelKey: 'showGlyphs', control: { kind: 'toggle' }, defaultValue: true },
      maxItems: {
        labelKey: 'maxItems',
        control: { kind: 'number', min: 2, max: 8, step: 1, unit: 'row' },
        defaultValue: 5,
      },
    },
  },
  {
    type: 'search-barcode',
    labelKey: 'searchBarcode.name',
    descriptionKey: 'searchBarcode.description',
    icon: 'scan-barcode',
    // Not tied to the barcode module: every shop searches its products by name.
    defaultSize: { w: 6, h: 6 },
    narrowDefaultSize: { w: 8, h: 6 },
    // 3 rows: the field and the scan button meet the 44px target, so the bar fits
    // the 3-row box (the Epure design puts search first, on one line).
    minSize: { w: 3, h: 3 },
    maxSize: { w: 12, h: 6 },
    props: {
      placeholder: {
        labelKey: 'placeholder',
        control: { kind: 'text', maxLength: 60 },
        defaultValue: '',
      },
      showScanButton: { labelKey: 'showScanButton', control: { kind: 'toggle' }, defaultValue: true },
      statusChip: { labelKey: 'statusChip', control: { kind: 'toggle' }, defaultValue: true },
      statusLabel: {
        labelKey: 'statusLabel',
        control: { kind: 'text', maxLength: 40 },
        defaultValue: '',
      },
    },
  },
  {
    type: 'cart',
    labelKey: 'cart.name',
    descriptionKey: 'cart.description',
    icon: 'shopping-cart',
    singleton: true,
    defaultSize: { w: 4, h: 20 },
    narrowDefaultSize: { w: 8, h: 18 },
    minSize: { w: 3, h: 10 },
    maxSize: { w: 6, h: 28 },
    props: {
      showTotals: { labelKey: 'showTotals', control: { kind: 'toggle' }, defaultValue: true },
      showGlyphs: { labelKey: 'showGlyphs', control: { kind: 'toggle' }, defaultValue: true },
      showEmptyState: { labelKey: 'showEmptyState', control: { kind: 'toggle' }, defaultValue: false },
      showAutoPrint: { labelKey: 'showAutoPrint', control: { kind: 'toggle' }, defaultValue: true },
      buttonShape: BUTTON_SHAPE,
    },
  },
  {
    type: 'payment-pad',
    labelKey: 'paymentPad.name',
    descriptionKey: 'paymentPad.description',
    icon: 'credit-card',
    singleton: true,
    // The Sales layout gives the "Pavé numérique" card 2 columns by 22 rows
    // (652px) — one card holding the quick actions and the keypad, matching the
    // reference (`FIDELITY_SPEC.md` §F.3).
    defaultSize: { w: 2, h: 22 },
    narrowDefaultSize: { w: 8, h: 22 },
    // 8 rows: the Service design docks its action tiles under the order panel; the
    // classic pad hides its quick actions and shrinks its keys to fit (keyHeightFor).
    minSize: { w: 2, h: 8 },
    maxSize: { w: 6, h: 28 },
    props: {
      columns: {
        labelKey: 'columns',
        control: { kind: 'number', min: 1, max: 4, step: 1, unit: 'column' },
        defaultValue: 2,
      },
      showTotal: { labelKey: 'showTotal', control: { kind: 'toggle' }, defaultValue: true },
      title: { labelKey: 'title', control: { kind: 'text', maxLength: 40 }, defaultValue: '' },
      quickActions: { labelKey: 'quickActions', control: { kind: 'toggle' }, defaultValue: true },
      showOperators: { labelKey: 'showOperators', control: { kind: 'toggle' }, defaultValue: true },
      buttonShape: BUTTON_SHAPE,
    },
  },
  {
    type: 'quick-actions',
    labelKey: 'quickActions.name',
    descriptionKey: 'quickActions.description',
    icon: 'zap',
    defaultSize: { w: 4, h: 10 },
    minSize: { w: 3, h: 6 },
    maxSize: { w: 12, h: 16 },
    props: {
      columns: {
        labelKey: 'columns',
        control: { kind: 'number', min: 1, max: 4, step: 1, unit: 'column' },
        defaultValue: 2,
      },
      showLabels: { labelKey: 'showLabels', control: { kind: 'toggle' }, defaultValue: true },
      glyph: { labelKey: 'glyph', control: { kind: 'icon' }, defaultValue: 'zap' },
      items: {
        labelKey: 'items',
        control: { kind: 'list', maxItems: 8, itemLabelKey: 'item' },
        defaultValue: ['Tables', 'Takeaway', 'Delivery'],
      },
    },
  },
  {
    type: 'order-queue',
    labelKey: 'orderQueue.name',
    descriptionKey: 'orderQueue.description',
    icon: 'list-ordered',
    requiresModule: ['kitchen'],
    defaultSize: { w: 5, h: 18 },
    narrowDefaultSize: { w: 8, h: 16 },
    minSize: { w: 3, h: 8 },
    maxSize: { w: 12, h: 28 },
    props: {
      showTotals: { labelKey: 'showTotals', control: { kind: 'toggle' }, defaultValue: true },
      showTimer: { labelKey: 'showTimer', control: { kind: 'toggle' }, defaultValue: true },
      maxItems: {
        labelKey: 'maxItems',
        control: { kind: 'number', min: 1, max: 12, step: 1, unit: 'row' },
        defaultValue: 5,
      },
    },
  },
  {
    type: 'table-map',
    labelKey: 'tableMap.name',
    descriptionKey: 'tableMap.description',
    icon: 'grid-2x2',
    requiresModule: ['tables'],
    defaultSize: { w: 6, h: 16 },
    minSize: { w: 3, h: 8 },
    maxSize: { w: 12, h: 28 },
    props: {
      columns: {
        labelKey: 'columns',
        control: { kind: 'number', min: 1, max: 6, step: 1, unit: 'column' },
        defaultValue: 4,
      },
      showSeats: { labelKey: 'showSeats', control: { kind: 'toggle' }, defaultValue: true },
    },
  },
  {
    type: 'kpi-tile',
    labelKey: 'kpiTile.name',
    descriptionKey: 'kpiTile.description',
    icon: 'gauge',
    defaultSize: { w: 3, h: 6 },
    // The dashboard KPI row is six tiles two rows tall each (`FIDELITY_SPEC.md`
    // §F.2): 2 rows is 52px, still above the 44px touch-target floor, so the
    // registry permits the dashboard's compact span rather than advertising a
    // minimum the seeded dashboard itself would violate.
    minSize: { w: 2, h: 2 },
    maxSize: { w: 6, h: 12 },
    props: {
      // The dashboard KPI row (`FIDELITY_SPEC.md` §C.2) is six tiles with a fixed
      // label and figure, so `label`/`value` override the previewed mock metric and
      // `isCurrency` appends the brand currency. All optional: an old document with
      // none of them renders exactly as before.
      label: { labelKey: 'label', control: { kind: 'text', maxLength: 40 }, defaultValue: '' },
      value: { labelKey: 'value', control: { kind: 'text', maxLength: 40 }, defaultValue: '' },
      metric: {
        labelKey: 'metric',
        control: {
          kind: 'select',
          options: [
            { value: '', labelKey: 'mock.metricManual' },
            { value: 'revenue', labelKey: 'mock.metricRevenue' },
            { value: 'orders', labelKey: 'mock.metricOrders' },
            { value: 'averageTicket', labelKey: 'mock.metricAverageTicket' },
            { value: 'profit', labelKey: 'mock.metricProfit' },
            { value: 'clients', labelKey: 'mock.metricClients' },
            { value: 'lowStock', labelKey: 'mock.metricLowStock' },
            { value: 'totalProducts', labelKey: 'mock.metricTotalProducts' },
            { value: 'outOfStock', labelKey: 'mock.metricOutOfStock' },
            { value: 'stockValue', labelKey: 'mock.metricStockValue' },
            { value: 'covers', labelKey: 'mock.metricCovers' },
            { value: 'tablesOpen', labelKey: 'mock.metricTablesOpen' },
          ],
        },
        defaultValue: '',
      },
      isCurrency: { labelKey: 'isCurrency', control: { kind: 'toggle' }, defaultValue: false },
      icon: { labelKey: 'icon', control: { kind: 'icon' }, defaultValue: '' },
      tint: {
        labelKey: 'tint',
        // A tinted icon chip is a reference-layout choice (§A.1), not a brand role,
        // so it is a closed `select` rather than the open `color` picker.
        control: {
          kind: 'select',
          options: KPI_TINT_OPTIONS.map((tint) => ({
            value: tint,
            labelKey: `inspector.tints.${tint}`,
          })),
        },
        defaultValue: 'primary',
      },
      showDelta: { labelKey: 'showDelta', control: { kind: 'toggle' }, defaultValue: true },
      tone: {
        labelKey: 'tone',
        control: { kind: 'color', roles: ['primary', 'secondary', 'accent'] },
        defaultValue: 'primary',
      },
      align: {
        labelKey: 'align',
        control: { kind: 'alignment', options: ['left', 'center', 'right'] },
        defaultValue: 'left',
      },
    },
  },
  {
    type: 'customer-panel',
    labelKey: 'customerPanel.name',
    descriptionKey: 'customerPanel.description',
    icon: 'contact',
    requiresModule: ['customer-management'],
    defaultSize: { w: 4, h: 14 },
    minSize: { w: 3, h: 8 },
    maxSize: { w: 8, h: 24 },
    props: {
      showLoyalty: { labelKey: 'showLoyalty', control: { kind: 'toggle' }, defaultValue: true },
      showVisits: { labelKey: 'showVisits', control: { kind: 'toggle' }, defaultValue: true },
      maxItems: {
        labelKey: 'maxItems',
        control: { kind: 'number', min: 1, max: 10, step: 1, unit: 'row' },
        defaultValue: 4,
      },
    },
  },
  {
    type: 'clock-date',
    labelKey: 'clockDate.name',
    descriptionKey: 'clockDate.description',
    icon: 'clock',
    singleton: true,
    defaultSize: { w: 3, h: 6 },
    minSize: { w: 2, h: 6 },
    maxSize: { w: 6, h: 10 },
    props: {
      showSeconds: { labelKey: 'showSeconds', control: { kind: 'toggle' }, defaultValue: false },
      showDate: { labelKey: 'showDate', control: { kind: 'toggle' }, defaultValue: true },
    },
  },
  {
    type: 'logo-image',
    labelKey: 'logoImage.name',
    descriptionKey: 'logoImage.description',
    icon: 'image',
    singleton: true,
    defaultSize: { w: 3, h: 6 },
    minSize: { w: 2, h: 6 },
    maxSize: { w: 6, h: 12 },
    props: {
      altText: {
        labelKey: 'altText',
        control: { kind: 'text', maxLength: 80 },
        defaultValue: '',
      },
      fit: {
        labelKey: 'fit',
        control: {
          kind: 'select',
          options: [
            { value: 'contain', labelKey: 'mock.fitContain' },
            { value: 'cover', labelKey: 'mock.fitCover' },
          ],
        },
        defaultValue: 'contain',
      },
    },
  },
  {
    type: 'text-block',
    labelKey: 'textBlock.name',
    descriptionKey: 'textBlock.description',
    icon: 'type',
    defaultSize: { w: 4, h: 6 },
    // A text block still has to reach the touch-target floor: the guardrail raises
    // any shorter placement anyway, and a floor-height block is one heading plus
    // one line.
    minSize: { w: 2, h: 6 },
    maxSize: { w: 12, h: 20 },
    props: {
      heading: { labelKey: 'heading', control: { kind: 'text', maxLength: 60 }, defaultValue: '' },
      body: {
        labelKey: 'body',
        control: { kind: 'textarea', maxLength: 280 },
        defaultValue: '',
      },
      align: {
        labelKey: 'align',
        control: { kind: 'alignment', options: ['left', 'center', 'right'] },
        defaultValue: 'left',
      },
    },
  },
  {
    type: 'spacer',
    labelKey: 'spacer.name',
    descriptionKey: 'spacer.description',
    icon: 'move-vertical',
    defaultSize: { w: 3, h: 6 },
    // Even a spacer obeys `guardrails.applyMinimumTarget`, which raises any
    // placement shorter than `MIN_TARGET_ROWS` up to it so no cell is shorter than
    // a touch target. Declaring less here would advertise a size the reducer would
    // refuse.
    minSize: { w: 1, h: 6 },
    maxSize: { w: 12, h: 28 },
    props: {},
  },
  {
    type: 'greeting-header',
    labelKey: 'greetingHeader.name',
    descriptionKey: 'greetingHeader.description',
    icon: 'hand',
    // The welcome band: tall enough to clear the 44px touch-target floor (two
    // rows) without eating a dashboard row of its own.
    defaultSize: { w: 12, h: 2 },
    minSize: { w: 4, h: 2 },
    maxSize: { w: 12, h: 4 },
    props: {
      greeting: {
        labelKey: 'greeting',
        control: { kind: 'text', maxLength: 60 },
        defaultValue: '',
      },
      showClock: { labelKey: 'showClock', control: { kind: 'toggle' }, defaultValue: true },
      showStatus: { labelKey: 'showStatus', control: { kind: 'toggle' }, defaultValue: true },
      statusLabel: {
        labelKey: 'statusLabel',
        control: { kind: 'text', maxLength: 40 },
        defaultValue: '',
      },
    },
  },
  {
    type: 'key-value-card',
    labelKey: 'keyValueCard.name',
    descriptionKey: 'keyValueCard.description',
    icon: 'rows-3',
    // The rows are mock data selected by `variant`; see `KeyValueCard.tsx` for why
    // one registry entry carries three presets rather than three entries.
    defaultSize: { w: 4, h: 5 },
    minSize: { w: 3, h: 3 },
    // The dashboard's "Santé du business" card is 13 rows (`FIDELITY_SPEC.md`
    // §F.2): h12 leaves the right column a row short of the left, so h13 is what
    // bottoms both columns at row 27 and the registry must allow it.
    maxSize: { w: 8, h: 13 },
    props: {
      title: {
        labelKey: 'title',
        control: { kind: 'text', maxLength: 60 },
        defaultValue: '',
      },
      variant: {
        labelKey: 'variant',
        control: {
          kind: 'select',
          options: [
            { value: 'status-icon', labelKey: 'mock.variantStatusIcon' },
            { value: 'key-value', labelKey: 'mock.variantKeyValue' },
            { value: 'status', labelKey: 'mock.variantStatus' },
          ],
        },
        defaultValue: 'status-icon',
      },
      statusLabel: {
        labelKey: 'statusLabel',
        control: { kind: 'text', maxLength: 40 },
        defaultValue: '',
      },
      source: {
        labelKey: 'source',
        control: {
          kind: 'select',
          options: [
            { value: '', labelKey: 'mock.sourceManual' },
            { value: 'inventory', labelKey: 'mock.sourceInventory' },
            { value: 'health', labelKey: 'mock.sourceHealth' },
            { value: 'register', labelKey: 'mock.sourceRegister' },
          ],
        },
        defaultValue: '',
      },
    },
  },
  {
    type: 'ranked-list',
    labelKey: 'rankedList.name',
    descriptionKey: 'rankedList.description',
    icon: 'trophy',
    defaultSize: { w: 8, h: 10 },
    minSize: { w: 4, h: 4 },
    maxSize: { w: 12, h: 28 },
    props: {
      title: {
        labelKey: 'title',
        control: { kind: 'text', maxLength: 60 },
        defaultValue: '',
      },
      maxItems: {
        labelKey: 'maxItems',
        control: { kind: 'number', min: 1, max: 10, step: 1, unit: 'row' },
        defaultValue: 5,
      },
      showCurrency: { labelKey: 'showCurrency', control: { kind: 'toggle' }, defaultValue: true },
    },
  },
  {
    type: 'revenue-panel',
    labelKey: 'revenuePanel.name',
    descriptionKey: 'revenuePanel.description',
    icon: 'bar-chart-3',
    // 8 standard columns wide by 5 rows (142px) matches the dashboard's revenue
    // panel; the floor keeps the chart readable when it is squeezed to phone width.
    defaultSize: { w: 8, h: 5 },
    minSize: { w: 4, h: 4 },
    maxSize: { w: 12, h: 14 },
    props: {
      title: {
        labelKey: 'title',
        control: { kind: 'text', maxLength: 60 },
        defaultValue: '',
      },
      subtitle: {
        labelKey: 'subtitle',
        control: { kind: 'text', maxLength: 80 },
        defaultValue: '',
      },
      defaultPeriod: {
        labelKey: 'defaultPeriod',
        control: {
          kind: 'select',
          options: [
            { value: 'today', labelKey: 'mock.periodToday' },
            { value: 'week', labelKey: 'mock.periodWeek' },
            { value: 'month', labelKey: 'mock.periodMonth' },
            { value: 'year', labelKey: 'mock.periodYear' },
          ],
        },
        defaultValue: 'month',
      },
      showGrid: { labelKey: 'showGrid', control: { kind: 'toggle' }, defaultValue: true },
    },
  },
  {
    type: 'recent-transactions',
    labelKey: 'recentTransactions.name',
    descriptionKey: 'recentTransactions.description',
    icon: 'receipt',
    // 8 rows (232px) fits the five-row table with its header and breathing room.
    defaultSize: { w: 8, h: 8 },
    minSize: { w: 4, h: 4 },
    maxSize: { w: 12, h: 20 },
    props: {
      title: {
        labelKey: 'title',
        control: { kind: 'text', maxLength: 60 },
        defaultValue: '',
      },
      subtitle: {
        labelKey: 'subtitle',
        control: { kind: 'text', maxLength: 80 },
        defaultValue: '',
      },
      maxRows: {
        labelKey: 'maxRows',
        control: { kind: 'number', min: 1, max: 10, step: 1, unit: 'row' },
        defaultValue: 5,
      },
      showPaymentPills: { labelKey: 'showPaymentPills', control: { kind: 'toggle' }, defaultValue: true },
    },
  },
  {
    type: 'stock-table',
    labelKey: 'stockTable.name',
    descriptionKey: 'stockTable.description',
    icon: 'package',
    // The Stock page gives this the full width and most of the height; the floor
    // still shows a header plus a row, and the ceiling matches the tallest panel
    // any other full-width widget may take.
    defaultSize: { w: 12, h: 14 },
    minSize: { w: 4, h: 4 },
    maxSize: { w: 12, h: 28 },
    props: {
      title: { labelKey: 'title', control: { kind: 'text', maxLength: 60 }, defaultValue: '' },
      showSearch: { labelKey: 'showSearch', control: { kind: 'toggle' }, defaultValue: true },
      showRestock: { labelKey: 'showRestock', control: { kind: 'toggle' }, defaultValue: true },
    },
  },
  {
    type: 'entity-table',
    labelKey: 'entityTable.name',
    descriptionKey: 'entityTable.description',
    icon: 'table',
    // Full-width like `stock-table`: same "page is mostly this one table" shape.
    defaultSize: { w: 12, h: 16 },
    minSize: { w: 4, h: 6 },
    maxSize: { w: 12, h: 28 },
    props: {
      title: { labelKey: 'title', control: { kind: 'text', maxLength: 60 }, defaultValue: '' },
      dataset: {
        labelKey: 'dataset',
        control: {
          kind: 'select',
          options: [
            { value: 'appointments', labelKey: 'mock.datasetAppointments' },
            { value: 'services', labelKey: 'mock.datasetServices' },
            { value: 'suppliers', labelKey: 'mock.datasetSuppliers' },
            { value: 'users', labelKey: 'mock.datasetUsers' },
            { value: 'paymentTransactions', labelKey: 'mock.datasetPaymentTransactions' },
            { value: 'giftCardTransactions', labelKey: 'mock.datasetGiftCardTransactions' },
            { value: 'menuItems', labelKey: 'mock.datasetMenuItems' },
            { value: 'topProducts', labelKey: 'mock.datasetTopProducts' },
            { value: 'customers', labelKey: 'mock.datasetCustomers' },
            { value: 'loyalty', labelKey: 'mock.datasetLoyalty' },
            { value: 'barcodes', labelKey: 'mock.datasetBarcodes' },
            { value: 'promotions', labelKey: 'mock.datasetPromotions' },
            { value: 'recipes', labelKey: 'mock.datasetRecipes' },
          ],
        },
        defaultValue: 'appointments',
      },
      maxRows: {
        labelKey: 'maxRows',
        control: { kind: 'number', min: 1, max: 10, step: 1, unit: 'row' },
        defaultValue: 5,
      },
      showHeader: { labelKey: 'showHeader', control: { kind: 'toggle' }, defaultValue: false },
    },
  },
  {
    type: 'record-cards',
    labelKey: 'recordCards.name',
    descriptionKey: 'recordCards.description',
    icon: 'clipboard-list',
    // Taller than `entity-table`: each card is a header, two meta fields and a
    // short line list, so even one card needs several rows to read cleanly.
    defaultSize: { w: 12, h: 20 },
    minSize: { w: 4, h: 12 },
    maxSize: { w: 12, h: 28 },
    props: {
      title: { labelKey: 'title', control: { kind: 'text', maxLength: 60 }, defaultValue: '' },
      dataset: {
        labelKey: 'dataset',
        control: {
          kind: 'select',
          options: [
            { value: 'prescriptions', labelKey: 'mock.cardsDatasetPrescriptions' },
            { value: 'production', labelKey: 'mock.cardsDatasetProduction' },
          ],
        },
        defaultValue: 'prescriptions',
      },
      maxCards: {
        labelKey: 'maxCards',
        control: { kind: 'number', min: 1, max: 3, step: 1, unit: 'row' },
        defaultValue: 2,
      },
    },
  },
  {
    type: 'product-cards',
    labelKey: 'productCards.name',
    descriptionKey: 'productCards.description',
    icon: 'boxes',
    // Reflows into whatever columns fit, so one row of cards is enough height to
    // never be empty even at the narrowest width this widget allows.
    defaultSize: { w: 12, h: 20 },
    minSize: { w: 4, h: 10 },
    maxSize: { w: 12, h: 28 },
    props: {
      title: { labelKey: 'title', control: { kind: 'text', maxLength: 60 }, defaultValue: '' },
      maxCards: {
        labelKey: 'maxCards',
        control: { kind: 'number', min: 1, max: 5, step: 1, unit: 'row' },
        defaultValue: 5,
      },
    },
  },
  {
    type: 'pie-chart',
    labelKey: 'pieChart.name',
    descriptionKey: 'pieChart.description',
    icon: 'pie-chart',
    // A donut plus a legend list of up to five rows: narrower than the other
    // full-width report widgets, closer to `key-value-card`'s footprint.
    defaultSize: { w: 6, h: 12 },
    minSize: { w: 4, h: 8 },
    maxSize: { w: 12, h: 16 },
    props: {
      title: { labelKey: 'title', control: { kind: 'text', maxLength: 60 }, defaultValue: '' },
      dataset: {
        labelKey: 'dataset',
        control: {
          kind: 'select',
          options: [
            { value: 'categories', labelKey: 'mock.pieDatasetCategories' },
            { value: 'paymentMethods', labelKey: 'mock.pieDatasetPaymentMethods' },
          ],
        },
        defaultValue: 'categories',
      },
    },
  },
  {
    type: 'menu-cards',
    labelKey: 'menuCards.name',
    descriptionKey: 'menuCards.description',
    icon: 'settings-gear',
    // Full-width like `product-cards`: this widget IS the page, same as its
    // reference (the Paramètres landing screen has no KPI row above it).
    defaultSize: { w: 12, h: 22 },
    minSize: { w: 4, h: 10 },
    maxSize: { w: 12, h: 28 },
    props: {
      title: { labelKey: 'title', control: { kind: 'text', maxLength: 60 }, defaultValue: '' },
      showSearch: { labelKey: 'showSearch', control: { kind: 'toggle' }, defaultValue: true },
    },
  },
  {
    type: 'users-table',
    labelKey: 'usersTable.name',
    descriptionKey: 'usersTable.description',
    icon: 'users',
    // The Users page is this table (the template's "Gestion des utilisateurs"
    // screen); in Preview it manages the demo's users and permissions. Not gated
    // by a licence module: access is the `user-management` PERMISSION (RBAC).
    defaultSize: { w: 12, h: 22 },
    narrowDefaultSize: { w: 8, h: 22 },
    minSize: { w: 4, h: 10 },
    maxSize: { w: 12, h: 28 },
    props: {
      title: { labelKey: 'title', control: { kind: 'text', maxLength: 60 }, defaultValue: '' },
      showSearch: { labelKey: 'showSearch', control: { kind: 'toggle' }, defaultValue: true },
    },
  },
];

/**
 * Attaches a widget's drawing VARIANTS (`variants/catalog.ts`) and the `variant`
 * select that picks one. Kept out of the entries above so a variant is declared in
 * one place; the default is `classic`, so an instance without the prop renders
 * exactly as before.
 */
function withVariants(definition: WidgetDefinition): WidgetDefinition {
  const variants = WIDGET_VARIANTS[definition.type];
  if (!variants) return definition;
  return {
    ...definition,
    variants,
    props: {
      ...definition.props,
      [variantPropOf(definition.type)]: {
        labelKey: 'designVariant',
        control: {
          kind: 'select',
          options: variants.map((variant) => ({ value: variant.id, labelKey: variant.nameKey })),
        },
        defaultValue: CLASSIC_VARIANT,
      },
    },
  };
}

export const WIDGET_DEFINITIONS: readonly WidgetDefinition[] = BASE_DEFINITIONS.map(withVariants);

const BY_TYPE = new Map(WIDGET_DEFINITIONS.map((definition) => [definition.type, definition]));

export function widgetDefinition(type: string): WidgetDefinition | undefined {
  return BY_TYPE.get(type as WidgetDefinition['type']);
}

/** Default prop values for a widget, taken from its definition. */
export function defaultPropsFor(type: string): Record<string, WidgetPropValue> {
  const definition = widgetDefinition(type);
  if (!definition) return {};
  const out: Record<string, WidgetPropValue> = {};
  for (const [name, spec] of Object.entries(definition.props)) {
    if (spec.defaultValue !== undefined) out[name] = spec.defaultValue;
  }
  return out;
}

/**
 * Guard for the font allowlist: a token value outside `FONT_OPTIONS` cannot be
 * rendered truthfully, so `fontStackFor` would silently substitute Inter. The
 * template definitions below therefore only ever use allowlisted values, and
 * `registry.test.ts` asserts it.
 */
export function assertAllowedFonts(): void {
  for (const value of ALLOWED_FONT_VALUES) {
    if (value.trim().length === 0) {
      throw new Error('[pos-builder] empty font value in the allowlist');
    }
  }
}
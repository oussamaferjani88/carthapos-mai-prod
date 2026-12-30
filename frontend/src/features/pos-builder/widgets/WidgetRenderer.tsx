import type { WidgetInstance } from '../contract/layoutDocument';
import type { WidgetType } from '../contract/widgetTypes';
import type { DesignTokens } from '../contract/designTokens';
import { businessInitials } from '../utils/brandUpload';
import { HeaderBar } from './HeaderBar';
import { NavBar } from './NavBar';
import { ProductGrid, type PhotoSize } from './ProductGrid';
import { CategoryBar } from './CategoryBar';
import { SearchBarcode } from './SearchBarcode';
import { Cart } from './Cart';
import { PaymentPad } from './PaymentPad';
import { QuickActions } from './QuickActions';
import { OrderQueue } from './OrderQueue';
import { TableMap } from './TableMap';
import { KpiTile } from './KpiTile';
import { CustomerPanel } from './CustomerPanel';
import { ClockDate } from './ClockDate';
import { LogoImage } from './LogoImage';
import { TextBlock } from './TextBlock';
import { Spacer } from './Spacer';
import { GreetingHeader } from './GreetingHeader';
import { KeyValueCard } from './KeyValueCard';
import { RankedList } from './RankedList';
import { RevenuePanel } from './RevenuePanel';
import { RecentTransactions } from './RecentTransactions';
import { StockTable } from './StockTable';
import { EntityTable } from './EntityTable';
import { RecordCards } from './RecordCards';
import { ProductCards } from './ProductCards';
import { PieChart } from './PieChart';
import { MenuCards } from './MenuCards';
import { UsersTable } from './UsersTable';
import { WidgetFrame } from './WidgetFrame';
import { resolveVariant } from './variants/catalog';
import { ticketOptions } from './ticketOptions';
import { ProductGridTiles } from './variants/ProductGridTiles';
import { CategoryBarChips } from './variants/CategoryBarChips';
import { CategoryBarCarte } from './variants/CategoryBarCarte';
import { CategoryBarColumn } from './variants/CategoryBarColumn';
import { CategoryBarComptoir } from './variants/CategoryBarComptoir';
import { TicketArea } from './TicketArea';
import { CartTicket } from './variants/CartTicket';
import { CartComptoir } from './variants/CartComptoir';
import { CartBill, CartDense, CartInk, CartLine } from './variants/CartSkins';
import { CartBag, CartBoxed, CartCounter, CartRegister } from './variants/CartCheck';
import { CategoryBarBlocks, CategoryBarCounts, CategoryBarStack } from './variants/CategoryBarBlocks';
import { PaymentPadCash } from './variants/PaymentPadCash';
import { PaymentPadSmart } from './variants/PaymentPadSmart';
import { ProductGridCards, ProductGridLetters, ProductGridQuick, ProductGridResults, ProductGridServices, ProductGridShowcase } from './variants/ProductGridCards';
import { ProductGridMosaic, ProductGridPoster, ProductGridStudio } from './variants/ProductGridMosaic';
import { ProductGridComptoir } from './variants/ProductGridComptoir';
import { ProductGridDense } from './variants/ProductGridDense';
import { ProductGridGlow } from './variants/ProductGridGlow';
import { ProductGridKeys } from './variants/ProductGridKeys';
import { ProductGridMenu } from './variants/ProductGridMenu';
import { ProductGridPhoto } from './variants/ProductGridPhoto';
import { PaymentPadCompactTiles } from './variants/PaymentPadCompactTiles';
import { SearchPill } from './variants/SearchPill';
import { KpiTileBold } from './variants/KpiTileBold';
import { GreetingBanner } from './variants/GreetingBanner';
import { GreetingCompact } from './variants/GreetingCompact';
import { KeyValueTiles } from './variants/KeyValueTiles';
import { KpiTileAccent, KpiTileSolid } from './variants/KpiTileColor';
import { RankedListPodium } from './variants/RankedListPodium';
import { RecentTransactionsCards } from './variants/RecentTransactionsCards';
import { ProductGridButtons } from './variants/ProductGridButtons';
import { CategoryBarTabs } from './variants/CategoryBarTabs';
import { CartOrder } from './variants/CartOrder';
import { PaymentPadServiceActions } from './variants/PaymentPadServiceActions';
import { RankedListBars } from './variants/RankedListBars';
import { ProductGridList } from './variants/ProductGridList';
import { CategoryBarUnderline } from './variants/CategoryBarUnderline';
import { CartMinimal } from './variants/CartMinimal';
import { PaymentPadMinimal } from './variants/PaymentPadMinimal';
import { KpiTileMinimal } from './variants/KpiTileMinimal';
import { RankedListClean } from './variants/RankedListClean';
import { SearchMinimal } from './variants/SearchMinimal';
import { KpiTileSparkline } from './variants/KpiTileSparkline';
import { RevenuePanelArea } from './variants/RevenuePanelArea';
import { RecentTransactionsClean } from './variants/RecentTransactionsClean';
import { KeyValueCompact } from './variants/KeyValueCompact';
import { KPI_TINT_OPTIONS } from './styles';
import { KEY_VALUE_SOURCES, KPI_METRICS } from './dashboardLive';
import { defaultPropsFor } from './registry';
import {
  MOCK_BUSINESS_NAME,
  MOCK_APP_TITLE,
  ENTITY_TABLE_DATASET_KEYS,
  RECORD_CARD_DATASET_KEYS,
  PIE_CHART_DATASET_KEYS,
} from './mockData';

/**
 * Type -> component lookup, plus the prop plumbing that turns a stored
 * `WidgetInstance.props` record into real props.
 *
 * Props are passed through a tiny coercer rather than `as`-cast, because
 * `WidgetInstance.props` is `Record<string, unknown>` by contract and the values
 * came from JSON. A stored `"3"` must render as `3`, and a missing key must fall
 * back to the definition's default — otherwise a document hand-edited or written
 * by an older version crashes a widget.
 */

/**
 * Values a widget component will accept. Arrays are carried so a `list` prop reaches
 * the renderer intact; the individual widgets ignore the ones they do not use, which
 * is what keeps a content prop from having to be implemented by sixteen components
 * before it can be edited.
 */
type PropValue = string | number | boolean | readonly string[] | undefined;

export interface WidgetRendererProps {
  readonly instance: WidgetInstance;
  readonly tokens: DesignTokens;
  readonly mode: 'light' | 'dark';
  /** True while the module(s) this widget needs are enabled for the licence. */
  readonly enabled: boolean;
  /** Translated widget name, used as the frame's accessible label. */
  readonly label: string;
  /** Translated reason shown when `enabled` is false. */
  readonly disabledLabel: string;
  /**
   * True only on the preview canvas (see `PreviewCanvas`).
   *
   * Some widgets carry controls that would otherwise be inert — the revenue
   * panel's period tabs. Letting them act in the editor would mutate what the
   * operator is looking at without touching the document, so they are enabled
   * only here. Optional and defaulting to false, so every existing call site and
   * test that renders `WidgetRenderer` directly keeps its current behaviour.
   */
  readonly interactive?: boolean;
}

const BUSINESS = MOCK_BUSINESS_NAME;
const APP_TITLE = MOCK_APP_TITLE;
/** The `cart` variants that show their table themselves (CartOrder, CartComptoir and its skins, CartCheck). */
const TICKETS_WITH_TABLE: ReadonlySet<string> = new Set(['order', 'comptoir', 'bill', 'ink', 'dense', 'line', 'check', 'bag', 'register', 'counter']);

export function WidgetRenderer({
  instance,
  tokens,
  mode,
  enabled,
  label,
  disabledLabel,
  interactive = false,
}: WidgetRendererProps) {
  const props = { ...defaultPropsFor(instance.type), ...coerceProps(instance.props) };

  const body = renderBody(instance.type, props, tokens, label, interactive);

  return (
    <WidgetFrame
      widgetType={instance.type}
      tokens={tokens}
      mode={mode}
      label={label}
      disabled={!enabled}
      disabledLabel={disabledLabel}
      styleOverride={instance.style}
      buttonShape={buttonShapeOf(props.buttonShape)}
      className="h-full w-full"
    >
      {body}
    </WidgetFrame>
  );
}

/** Undefined keeps the shape the style was drawn with. */
function buttonShapeOf(value: PropValue | undefined) {
  return value === 'square' || value === 'rounded' || value === 'pill' ? value : undefined;
}

function renderBody(
  type: WidgetType,
  props: Record<string, PropValue>,
  tokens: DesignTokens,
  label: string,
  interactive: boolean,
) {
  // The drawing variant: missing or unknown is classic, so an instance saved
  // before variants existed renders exactly as it always did.
  const variant = resolveVariant(type, props);
  // Variant ids are only unique per type; each View is read by its own case below.
  const ProductGridView =
    {
      tiles: ProductGridTiles,
      buttons: ProductGridButtons,
      list: ProductGridList,
      comptoir: ProductGridComptoir,
      menu: ProductGridMenu,
      photo: ProductGridPhoto,
      dense: ProductGridDense,
      glow: ProductGridGlow,
      keys: ProductGridKeys,
      mosaic: ProductGridMosaic,
      poster: ProductGridPoster,
      studio: ProductGridStudio,
      showcase: ProductGridShowcase,
      cards: ProductGridCards,
      letters: ProductGridLetters,
      quick: ProductGridQuick,
      services: ProductGridServices,
      results: ProductGridResults,
    }[variant] ?? ProductGrid;
  const CategoryBarView =
    { 'chips-icons': CategoryBarChips, tabs: CategoryBarTabs, underline: CategoryBarUnderline, comptoir: CategoryBarComptoir, column: CategoryBarColumn, carte: CategoryBarCarte, blocks: CategoryBarBlocks, counts: CategoryBarCounts, stack: CategoryBarStack }[variant] ?? CategoryBar;
  const SearchBarcodeView = { pill: SearchPill, minimal: SearchMinimal }[variant] ?? SearchBarcode;
  const CartView = { ticket: CartTicket, order: CartOrder, minimal: CartMinimal, comptoir: CartComptoir, bill: CartBill, ink: CartInk, dense: CartDense, line: CartLine, check: CartBoxed, bag: CartBag, register: CartRegister, counter: CartCounter }[variant] ?? Cart;
  const PaymentPadView =
    {
      'compact-tiles': PaymentPadCompactTiles,
      'service-actions': PaymentPadServiceActions,
      minimal: PaymentPadMinimal,
      cash: PaymentPadCash,
      smart: PaymentPadSmart,
    }[variant] ?? PaymentPad;
  const RankedListView = { bars: RankedListBars, clean: RankedListClean, podium: RankedListPodium }[variant] ?? RankedList;
  const KpiTileView = { bold: KpiTileBold, minimal: KpiTileMinimal, sparkline: KpiTileSparkline, solid: KpiTileSolid, accent: KpiTileAccent }[variant] ?? KpiTile;
  const RevenuePanelView = variant === 'area' ? RevenuePanelArea : RevenuePanel;
  const RecentTransactionsView = { clean: RecentTransactionsClean, cards: RecentTransactionsCards }[variant] ?? RecentTransactions;
  // key-value-card keeps its drawing variant in `look` (see variants/catalog.ts).
  const KeyValueCardView = { compact: KeyValueCompact, tiles: KeyValueTiles }[variant] ?? KeyValueCard;
  const GreetingHeaderView = { compact: GreetingCompact, banner: GreetingBanner }[variant] ?? GreetingHeader;

  switch (type) {
    case 'header-bar':
      return (
        <HeaderBar
          businessName={tokens.business.name || BUSINESS}
          appTitle={tokens.business.appTitle || APP_TITLE}
          showBusinessName={bool(props.showBusinessName, true)}
          showAppTitle={bool(props.showAppTitle, false)}
          align={oneOf(props.align, ['left', 'center', 'right'], 'left')}
        />
      );
    case 'nav-bar':
      return (
        <NavBar
          position={oneOf(props.position, ['top', 'left'], 'top')}
          showLabels={bool(props.showLabels, true)}
          maxItems={int(props.maxItems, 6, 2, 8)}
        />
      );
    case 'product-grid':
      return (
        <ProductGridView
          columns={int(props.columns, 3, 1, 6)}
          showPrices={bool(props.showPrices, true)}
          showGlyphs={bool(props.showGlyphs, true)}
          showOutOfStock={bool(props.showOutOfStock, true)}
          showStock={bool(props.showStock, false)}
          photoSize={oneOf(props.photoSize, ['small', 'medium', 'large'], 'medium') as PhotoSize}
          currency={tokens.locale.currency}
          currencyPosition={tokens.locale.currencyPosition}
        />
      );
    case 'category-bar':
      return (
        <CategoryBarView
          showGlyphs={bool(props.showGlyphs, true)}
          maxItems={int(props.maxItems, 5, 2, 8)}
        />
      );
    case 'search-barcode':
      return (
        <SearchBarcodeView
          placeholder={str(props.placeholder, '')}
          showScanButton={bool(props.showScanButton, true)}
          statusChip={bool(props.statusChip, true)}
          statusLabel={str(props.statusLabel, '')}
        />
      );
    case 'cart':
      return (
        <TicketArea ownSend={variant === 'order'} ownTable={TICKETS_WITH_TABLE.has(variant)}>
        <CartView
          showTotals={bool(props.showTotals, true)}
          showGlyphs={bool(props.showGlyphs, true)}
          showEmptyState={bool(props.showEmptyState, false)}
          showAutoPrint={bool(props.showAutoPrint, true)}
          options={ticketOptions(props)}
          currency={tokens.locale.currency}
          currencyPosition={tokens.locale.currencyPosition}
        />
        </TicketArea>
      );
    case 'payment-pad':
      return (
        <PaymentPadView
          columns={int(props.columns, 2, 1, 4)}
          showTotal={bool(props.showTotal, true)}
          title={str(props.title, '')}
          quickActions={bool(props.quickActions, true)}
          showOperators={bool(props.showOperators, true)}
          currency={tokens.locale.currency}
          currencyPosition={tokens.locale.currencyPosition}
        />
      );
    case 'quick-actions':
      return (
        <QuickActions
          columns={int(props.columns, 2, 1, 4)}
          showLabels={bool(props.showLabels, true)}
          items={strList(props.items)}
          glyph={str(props.glyph, 'zap')}
        />
      );
    case 'order-queue':
      return (
        <OrderQueue
          showTotals={bool(props.showTotals, true)}
          showTimer={bool(props.showTimer, true)}
          maxItems={int(props.maxItems, 5, 1, 12)}
        />
      );
    case 'table-map':
      return (
        <TableMap
          columns={int(props.columns, 4, 1, 6)}
          showSeats={bool(props.showSeats, true)}
          currency={tokens.locale.currency}
          currencyPosition={tokens.locale.currencyPosition}
        />
      );
    case 'kpi-tile':
      return (
        <KpiTileView
          showDelta={bool(props.showDelta, true)}
          align={oneOf(props.align, ['left', 'center', 'right'], 'left')}
          tone={oneOf(props.tone, ['primary', 'secondary', 'accent'], 'primary') as
            'primary' | 'secondary' | 'accent'}
          index={int(props.index, 0, 0, 3)}
          icon={str(props.icon, '')}
          tint={oneOf(props.tint, KPI_TINT_OPTIONS, 'primary')}
          label={str(props.label, '')}
          value={str(props.value, '')}
          metric={oneOf(props.metric, KPI_METRICS, '') as (typeof KPI_METRICS)[number] | ''}
          isCurrency={bool(props.isCurrency, false)}
          currency={tokens.locale.currency}
          currencyPosition={tokens.locale.currencyPosition}
        />
      );
    case 'customer-panel':
      return (
        <CustomerPanel
          showLoyalty={bool(props.showLoyalty, true)}
          showVisits={bool(props.showVisits, true)}
          maxItems={int(props.maxItems, 4, 1, 10)}
        />
      );
    case 'clock-date':
      return (
        <ClockDate
          showSeconds={bool(props.showSeconds, false)}
          showDate={bool(props.showDate, true)}
          look={oneOf(variant, ['classic', 'filled', 'line'], 'classic') as 'classic' | 'filled' | 'line'}
        />
      );
    case 'logo-image':
      return (
        <LogoImage
          altText={str(props.altText, '')}
          fit={oneOf(props.fit, ['contain', 'cover'], 'contain')}
          initials={businessInitials(tokens.business.name)}
          logo={tokens.business.logo}
          look={oneOf(variant, ['classic', 'plain', 'round'], 'classic') as 'classic' | 'plain' | 'round'}
        />
      );
    case 'text-block':
      return (
        <TextBlock
          heading={str(props.heading, '')}
          body={str(props.body, '')}
          align={oneOf(props.align, ['left', 'center', 'right'], 'left')}
          look={oneOf(variant, ['classic', 'accent', 'filled', 'plain'], 'classic') as 'classic' | 'accent' | 'filled' | 'plain'}
        />
      );
    case 'spacer':
      return <Spacer showOutline={bool(props.showOutline, true)} />;
    case 'greeting-header':
      return (
        <GreetingHeaderView
          greeting={str(props.greeting, '')}
          showClock={bool(props.showClock, true)}
          showStatus={bool(props.showStatus, true)}
          statusLabel={str(props.statusLabel, '')}
        />
      );
    case 'key-value-card':
      return (
        <KeyValueCardView
          title={str(props.title, '')}
          variant={oneOf(props.variant, ['status-icon', 'key-value', 'status'], 'status-icon')}
          statusLabel={str(props.statusLabel, '')}
          source={oneOf(props.source, KEY_VALUE_SOURCES, '') as (typeof KEY_VALUE_SOURCES)[number] | ''}
        />
      );
    case 'ranked-list':
      return (
        <RankedListView
          title={str(props.title, '')}
          maxItems={int(props.maxItems, 5, 1, 10)}
          showCurrency={bool(props.showCurrency, true)}
          currency={tokens.locale.currency}
          currencyPosition={tokens.locale.currencyPosition}
        />
      );
    case 'revenue-panel':
      return (
        <RevenuePanelView
          title={str(props.title, '')}
          subtitle={str(props.subtitle, '')}
          defaultPeriod={oneOf(props.defaultPeriod, ['today', 'week', 'month', 'year'], 'month')}
          showGrid={bool(props.showGrid, true)}
          interactive={interactive}
        />
      );
    case 'recent-transactions':
      return (
        <RecentTransactionsView
          title={str(props.title, '')}
          subtitle={str(props.subtitle, '')}
          maxRows={int(props.maxRows, 5, 1, 10)}
          showPaymentPills={bool(props.showPaymentPills, true)}
          currency={tokens.locale.currency}
          currencyPosition={tokens.locale.currencyPosition}
        />
      );
    case 'stock-table':
      return (
        <StockTable
          title={str(props.title, '')}
          showSearch={bool(props.showSearch, true)}
          showRestock={bool(props.showRestock, true)}
          look={oneOf(variant, ['classic', 'striped'], 'classic') as 'classic' | 'striped'}
          currency={tokens.locale.currency}
          currencyPosition={tokens.locale.currencyPosition}
        />
      );
    case 'entity-table':
      return (
        <EntityTable
          title={str(props.title, '')}
          dataset={oneOf(props.dataset, ENTITY_TABLE_DATASET_KEYS, 'appointments')}
          maxRows={int(props.maxRows, 5, 1, 10)}
          showHeader={bool(props.showHeader, false)}
          currency={tokens.locale.currency}
          currencyPosition={tokens.locale.currencyPosition}
        />
      );
    case 'record-cards':
      return (
        <RecordCards
          title={str(props.title, '')}
          dataset={oneOf(props.dataset, RECORD_CARD_DATASET_KEYS, 'prescriptions')}
          maxCards={int(props.maxCards, 2, 1, 3)}
          currency={tokens.locale.currency}
          currencyPosition={tokens.locale.currencyPosition}
        />
      );
    case 'product-cards':
      return (
        <ProductCards
          title={str(props.title, '')}
          maxCards={int(props.maxCards, 5, 1, 5)}
          look={oneOf(variant, ['classic', 'rows'], 'classic') as 'classic' | 'rows'}
          currency={tokens.locale.currency}
          currencyPosition={tokens.locale.currencyPosition}
        />
      );
    case 'pie-chart':
      return (
        <PieChart title={str(props.title, '')} dataset={oneOf(props.dataset, PIE_CHART_DATASET_KEYS, 'categories')} />
      );
    case 'menu-cards':
      return <MenuCards title={str(props.title, '')} showSearch={bool(props.showSearch, true)} />;
    case 'users-table':
      return <UsersTable title={str(props.title, '')} showSearch={bool(props.showSearch, true)} />;
    default: {
      // Unreachable for a document that passed `WIDGET_TYPES` validation, but a
      // document can arrive from JSON written by a newer builder.
      const exhaustive: never = type;
      void exhaustive;
      return <div data-testid="widget-unknown">{label}</div>;
    }
  }
}

function coerceProps(raw: Readonly<Record<string, unknown>>): Record<string, PropValue> {
  const out: Record<string, PropValue> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      out[key] = value;
      continue;
    }
    // A list prop. Copied, never aliased: the document must not share an array with
    // a component's render output.
    if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
      out[key] = [...value];
    }
  }
  return out;
}

function bool(value: PropValue, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return fallback;
}

function int(value: PropValue, fallback: number, min: number, max: number): number {
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

function str(value: PropValue, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function strList(value: PropValue): readonly string[] | undefined {
  return Array.isArray(value) && value.length > 0 ? value : undefined;
}

function oneOf<T extends string>(value: PropValue, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}
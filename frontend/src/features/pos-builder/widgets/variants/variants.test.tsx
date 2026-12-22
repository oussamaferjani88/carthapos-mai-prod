import '@/i18n/config';

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import i18n from 'i18next';

import { POS_BUILDER_NAMESPACE, registerBuilderI18n } from '../../i18n/register';
import { DEFAULT_TOKENS } from '../../contract/designTokens';
import type { WidgetInstance } from '../../contract/layoutDocument';
import type { WidgetType } from '../../contract/widgetTypes';
import { DemoProvider } from '../../demo/DemoProvider';
import { useDemoState } from '../../demo/demoContext';
import { selectCart, selectKpis, selectSales } from '../../demo/demoState';
import { DESIGNS } from '../../designs/registry';
import { WIDGET_DEFINITIONS, defaultPropsFor } from '../registry';
import { WidgetRenderer } from '../WidgetRenderer';
import { CLASSIC_VARIANT, WIDGET_VARIANTS, resolveVariant, variantPropOf } from './catalog';
import { CartTicket } from './CartTicket';
import { CategoryBarChips } from './CategoryBarChips';
import { KpiTileBold } from './KpiTileBold';
import { PaymentPadCompactTiles } from './PaymentPadCompactTiles';
import { ProductGridTiles } from './ProductGridTiles';

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(() => 'id'), { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() }),
}));

beforeAll(() => registerBuilderI18n());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, { ns: POS_BUILDER_NAMESPACE, ...options });

function instance(type: WidgetType, props: Record<string, unknown>): WidgetInstance {
  return { instanceId: `probe-${type}`, type, props };
}

function renderWidget(type: WidgetType, props: Record<string, unknown>, mode: 'light' | 'dark' = 'light', size?: { w: number; h: number }) {
  return render(
    <div style={size ? { width: size.w * 100, height: size.h * 30 } : undefined}>
      <WidgetRenderer instance={instance(type, props)} tokens={DEFAULT_TOKENS} mode={mode} enabled label="Probe" disabledLabel="Off" />
    </div>,
  );
}

const typesWithVariants = Object.keys(WIDGET_VARIANTS) as WidgetType[];

describe('widget variants: the classic default', () => {
  it.each(typesWithVariants)('%s without a variant renders exactly like classic, and an unknown one falls back', (type) => {
    // Today's props, as a document saved before variants existed would hold them.
    // (The drawing variant's prop: `variant`, or `look` on key-value-card.)
    const prop = variantPropOf(type);
    const { [prop]: _variant, ...legacy } = defaultPropsFor(type);
    // Clock widgets render HH:MM; a frozen date keeps the three renders identical
    // even when a minute ticks over between them.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 24, 11, 59, 59));
    const without = renderWidget(type, legacy).container.innerHTML;
    cleanup();
    const classic = renderWidget(type, { ...legacy, [prop]: CLASSIC_VARIANT }).container.innerHTML;
    cleanup();
    const unknown = renderWidget(type, { ...legacy, [prop]: 'no-such-variant' }).container.innerHTML;
    vi.useRealTimers();
    expect(classic).toBe(without);
    expect(unknown).toBe(without);
    expect(resolveVariant(type, legacy)).toBe(CLASSIC_VARIANT);
    expect(resolveVariant(type, { [prop]: 'no-such-variant' })).toBe(CLASSIC_VARIANT);
  });

  it('declares classic first on every widget that has variants, and offers them in the inspector', () => {
    for (const type of typesWithVariants) {
      const definition = WIDGET_DEFINITIONS.find((entry) => entry.type === type)!;
      expect(definition.variants?.[0]?.id).toBe(CLASSIC_VARIANT);
      const control = definition.props[variantPropOf(type)]?.control;
      expect(control?.kind).toBe('select');
      expect(definition.props[variantPropOf(type)]?.defaultValue).toBe(CLASSIC_VARIANT);
    }
  });

  it('keeps key-value-card\'s own layout prop: its drawing variant lives in `look`', () => {
    const definition = WIDGET_DEFINITIONS.find((entry) => entry.type === 'key-value-card')!;
    expect(variantPropOf('key-value-card')).toBe('look');
    // `variant` is still the content layout select, untouched.
    expect(definition.props.variant?.labelKey).toBe('variant');
    expect(definition.props.look?.labelKey).toBe('designVariant');
    // A card's layout never reads as a drawing variant, and vice versa.
    expect(resolveVariant('key-value-card', { variant: 'status' })).toBe(CLASSIC_VARIANT);
    expect(resolveVariant('key-value-card', { variant: 'status', look: 'compact' })).toBe('compact');
    // A widget with no variants at all is still always classic.
    expect(WIDGET_DEFINITIONS.find((entry) => entry.type === 'spacer')!.variants).toBeUndefined();
  });
});

describe('every (type, variant) a design uses renders at min, default and large sizes, light and dark', () => {
  const used = new Map<string, { type: WidgetType; variant: string }>();
  for (const design of DESIGNS) {
    for (const [type, variant] of Object.entries(design.widgetVariants)) {
      used.set(`${type}/${variant}`, { type: type as WidgetType, variant: variant! });
    }
  }
  const cases = [...used.values()].flatMap(({ type, variant }) => {
    const definition = WIDGET_DEFINITIONS.find((entry) => entry.type === type)!;
    const large = { w: definition.maxSize.w, h: Math.min(definition.maxSize.h, definition.defaultSize.h * 2) };
    return (['light', 'dark'] as const).flatMap((mode) =>
      [definition.minSize, definition.defaultSize, large].map((size) => [`${type}/${variant}`, mode, size, type, variant] as const),
    );
  });

  it.each(cases)('%s %s %o', (_name, mode, size, type, variant) => {
    const { container } = renderWidget(type, { ...defaultPropsFor(type), [variantPropOf(type)]: variant }, mode, size);
    expect(container.querySelector(`[data-pb-variant="${variant}"]`)).not.toBeNull();
    // No raw i18n key reaches the DOM.
    expect(container.textContent).not.toMatch(/\b(widgets|variants|designs)\.[a-zA-Z]/);
  });
});

function DemoProbe() {
  const state = useDemoState();
  return (
    <>
      <span data-testid="probe-cart">{selectCart(state).reduce((sum, line) => sum + line.quantity, 0)}</span>
      <span data-testid="probe-sales">{selectSales(state).length}</span>
      <span data-testid="probe-orders">{selectKpis(state).orders}</span>
    </>
  );
}

describe('the Tuiles variants work live in Preview, like the classic ones', () => {
  function renderSales() {
    return render(
      <DemoProvider initialPageId="sales">
        <DemoProbe />
        <CategoryBarChips showGlyphs maxItems={6} />
        <ProductGridTiles columns={4} showPrices showGlyphs showOutOfStock />
        <CartTicket showTotals showGlyphs showEmptyState={false} showAutoPrint={false} currency="EUR" currencyPosition="before" />
        <KpiTileBold showDelta={false} align="left" label="Commandes" metric="orders" />
      </DemoProvider>,
    );
  }

  it('sells: tap tiles, change quantities, charge, and the dashboard moves', () => {
    renderSales();
    expect(screen.getByRole('article', { name: /^Commandes: 23$/ })).toBeInTheDocument();
    expect(screen.getByTestId('ticket-charge')).toBeDisabled();

    fireEvent.click(screen.getByTestId('product-card-p1'));
    fireEvent.click(screen.getByTestId('product-card-p1'));
    expect(screen.getByTestId('probe-cart').textContent).toBe('2');
    fireEvent.click(screen.getByTestId('ticket-inc-p1'));
    expect(screen.getByTestId('probe-cart').textContent).toBe('3');
    expect(within(screen.getByTestId('ticket-lines')).getByTestId('ticket-line-p1')).toBeInTheDocument();
    // 3 x 2.50
    expect(screen.getByTestId('ticket-total').textContent).toBe('€7.50');
    expect(screen.getByTestId('ticket-charge').textContent).toBe(t('widgets.variants.chargeTotal', { total: '€7.50' }));

    fireEvent.click(screen.getByTestId('ticket-method-card'));
    expect(screen.getByTestId('ticket-method-card')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('ticket-charge'));
    // The same receipt as the classic cart; Escape dismisses it.
    expect(screen.getByTestId('receipt-dialog')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.getByTestId('probe-sales').textContent).toBe('6');
    expect(screen.getByTestId('probe-cart').textContent).toBe('0');
    expect(screen.getByRole('article', { name: /^Commandes: 24$/ })).toBeInTheDocument();
  });

  it('filters by category from the chips', () => {
    renderSales();
    const all = screen.getAllByTestId(/^product-card-/).length;
    fireEvent.click(screen.getByTestId('category-pill-Boissons'));
    expect(screen.getByTestId('category-pill-Boissons')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByTestId(/^product-card-/).length).toBeLessThan(all);
  });

  it('expands the classic keypad from the Amount tile and comes back', () => {
    render(
      <DemoProvider initialPageId="sales">
        <PaymentPadCompactTiles columns={2} showTotal title="" quickActions showOperators />
      </DemoProvider>,
    );
    expect(screen.queryByTestId('payment-pad-display')).toBeNull();
    fireEvent.click(screen.getByTestId('payment-pad-quick-amount'));
    expect(screen.getByTestId('payment-pad-display')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('payment-pad-back'));
    expect(screen.getByTestId('payment-pad-quick-history')).toBeInTheDocument();
  });
});

describe('kpi-tile / bold', () => {
  it('draws the revenue trend only when showDelta is on', () => {
    render(<KpiTileBold showDelta align="left" label="Revenus" metric="revenue" />);
    expect(screen.getByRole('article', { name: /^Revenus: 1247\.50, / })).toBeInTheDocument();
    cleanup();
    render(<KpiTileBold showDelta={false} align="left" label="Couverts" metric="covers" />);
    expect(screen.getByRole('article', { name: /^Couverts: 41$/ })).toBeInTheDocument();
    expect(screen.queryByText(/vs/)).toBeNull();
  });
});

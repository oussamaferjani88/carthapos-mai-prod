import '@/i18n/config';

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import i18n from 'i18next';

import { POS_BUILDER_NAMESPACE, registerBuilderI18n } from '../i18n/register';
import { DEFAULT_TOKENS } from '../contract/designTokens';
import type { Page } from '../contract/layoutDocument';
import { DemoProvider } from '../demo/DemoProvider';
import { useDemoState } from '../demo/demoContext';
import { selectKpis, selectProducts } from '../demo/demoState';
import { WidgetRenderer } from '../widgets/WidgetRenderer';
import { resolveVariant } from '../widgets/variants/catalog';
import { designPages } from './applyDesign';
import { DESIGNS } from './registry';

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(() => 'id'), { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() }),
}));

// Renders two whole pages of widgets; the first render in a worker pays the cold
// module transform on the full parallel run.
vi.setConfig({ testTimeout: 20_000 });

beforeAll(() => registerBuilderI18n());
afterEach(() => cleanup());

const t = (key: string) => i18n.t(key, { ns: POS_BUILDER_NAMESPACE });

/** The button that pays the whole ticket, per cart variant. */
const CHECKOUT_TEST_ID: Readonly<Record<string, string>> = {
  classic: 'cart-pay',
  ticket: 'ticket-charge',
  order: 'order-pay',
  minimal: 'minimal-pay',
  comptoir: 'comptoir-pay-card',
  bill: 'comptoir-pay-card',
  ink: 'comptoir-pay-card',
  dense: 'comptoir-pay-card',
  line: 'comptoir-pay-card',
  check: 'comptoir-pay-card',
  bag: 'comptoir-pay-card',
  register: 'comptoir-pay-card',
  counter: 'comptoir-pay-card',
};

function Probe() {
  const state = useDemoState();
  return (
    <>
      <span data-testid="probe-stock-p1">{selectProducts(state).find((product) => product.id === 'p1')!.stock}</span>
      <span data-testid="probe-orders">{selectKpis(state).orders}</span>
    </>
  );
}

function PageView({ page }: { readonly page: Page }) {
  return (
    <section data-testid={`page-${page.pageId}`}>
      {page.instances.map((instance) => (
        <div key={instance.instanceId} style={{ width: 800, height: 600 }}>
          <WidgetRenderer instance={instance} tokens={DEFAULT_TOKENS} mode="light" enabled interactive label={instance.type} disabledLabel="Off" />
        </div>
      ))}
    </section>
  );
}

describe.each(DESIGNS.map((design) => [design.id, design] as const))('design %s in Preview', (_id, design) => {
  const pages = designPages(design);
  const sales = pages.find((page) => page.pageId === 'sales')!;
  const dashboard = pages.find((page) => page.pageId === 'dashboard')!;
  const cart = sales.instances.find((instance) => instance.type === 'cart')!;
  const checkoutId = CHECKOUT_TEST_ID[resolveVariant(cart.type, cart.props)];

  it('has a known checkout button for its cart', () => {
    expect(checkoutId).toBeDefined();
  });

  it('adds to the cart, changes a quantity, checks out, decrements stock and moves the Dashboard', () => {
    render(
      <DemoProvider initialPageId="sales">
        <Probe />
        <PageView page={sales} />
        <PageView page={dashboard} />
      </DemoProvider>,
    );
    const salesView = within(screen.getByTestId('page-sales'));
    const dashboardView = screen.getByTestId('page-dashboard');
    expect(dashboardView.textContent).toContain('1247.50');

    // A list row adds through its "+" button; every other grid through the card.
    const addP1 = () => fireEvent.click(salesView.queryByTestId('product-add-p1') ?? salesView.getByTestId('product-card-p1'));
    addP1();
    addP1();
    // Every cart labels its "+" with the same translated verb.
    const increase = salesView.getAllByRole('button', { name: new RegExp(`^${t('widgets.cart.increase')}`) });
    fireEvent.click(increase[0]!);

    fireEvent.click(salesView.getByTestId(checkoutId!));
    fireEvent.keyDown(document, { key: 'Escape' });

    // 3 espressos sold: stock 120 -> 117, one more order, revenue 1247.50 + 7.50.
    expect(screen.getByTestId('probe-stock-p1').textContent).toBe('117');
    expect(screen.getByTestId('probe-orders').textContent).toBe('24');
    expect(dashboardView.textContent).toContain('1255.00');
  });
});

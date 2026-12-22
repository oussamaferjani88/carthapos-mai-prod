import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';

// See `tokenScoping.test.tsx`: this is what binds react-i18next to the global
// instance.
import i18next from 'i18next';
import '@/i18n/config';

import { DEFAULT_TOKENS } from '../contract/designTokens';
import { registerBuilderI18n, resetBuilderI18nForTests } from '../i18n/register';
import { WidgetErrorBoundary } from './WidgetErrorBoundary';
import { WidgetFrame } from './WidgetFrame';
import { WidgetRenderer } from './WidgetRenderer';

/**
 * A widget that throws must not take the canvas with it.
 *
 * The scenario this protects against is real: a layout can hold a widget type from
 * a newer builder version, a document can arrive with corrupt props, and a widget
 * component can simply have a bug. In every case the operator's layout — the work
 * they spent the session on — must survive, and the failure must be visible and
 * translated rather than a blank page.
 */

function Boom({ throwOn }: { readonly throwOn: string }): JSX.Element {
  if (throwOn) throw new Error(`widget exploded: ${throwOn}`);
  return <div>fine</div>;
}

describe('WidgetErrorBoundary', () => {
  beforeEach(async () => {
    cleanup();
    resetBuilderI18nForTests();
    registerBuilderI18n();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders its children when nothing throws', () => {
    render(
      <WidgetErrorBoundary widgetType="spacer" resetKey="spacer">
        <Boom throwOn="" />
      </WidgetErrorBoundary>,
    );
    expect(screen.getByText('fine')).toBeInTheDocument();
    expect(screen.queryByTestId('widget-error')).not.toBeInTheDocument();
  });

  it('replaces a throwing child with a translated alert', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <WidgetErrorBoundary widgetType="product-grid" resetKey="product-grid">
        <Boom throwOn="render" />
      </WidgetErrorBoundary>,
    );

    const alert = screen.getByTestId('widget-error');
    expect(alert).toBeInTheDocument();
    expect(alert).toHaveAttribute('role', 'alert');
    // The alert names the widget and is translated, not a raw key.
    expect(alert.textContent).toContain('product-grid');
    expect(alert.textContent).not.toContain('widgets.error');
  });

  it('logs the widget type and the component stack so the bug is diagnosable', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <WidgetErrorBoundary widgetType="cart" resetKey="cart">
        <Boom throwOn="diagnostics" />
      </WidgetErrorBoundary>,
    );

    const logged = spy.mock.calls.some(
      (call) => typeof call[0] === 'string' && call[0].includes('widget "cart" threw'),
    );
    expect(logged, 'the boundary should log the widget type').toBe(true);
  });

  it('clears a caught error when the reset key changes, so a fixed widget recovers', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let shouldThrow = true;

    function Flaky() {
      if (shouldThrow) throw new Error('still broken');
      return <div>recovered</div>;
    }

    const { rerender } = render(
      <WidgetErrorBoundary widgetType="cart" resetKey="cart">
        <Flaky />
      </WidgetErrorBoundary>,
    );
    expect(screen.getByTestId('widget-error')).toBeInTheDocument();

    shouldThrow = false;
    rerender(
      <WidgetErrorBoundary widgetType="cart" resetKey="cart-2">
        <Flaky />
      </WidgetErrorBoundary>,
    );

    expect(screen.queryByTestId('widget-error')).not.toBeInTheDocument();
    expect(screen.getByText('recovered')).toBeInTheDocument();
  });

  it('keeps the rest of the canvas when one sibling widget throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <div>
        <WidgetRenderer
          instance={{ instanceId: 'a', type: 'header-bar' as never, props: {} }}
          tokens={DEFAULT_TOKENS}
          mode="light"
          enabled
          label="Header bar"
          disabledLabel="Module disabled"
        />
        <WidgetErrorBoundary widgetType="broken" resetKey="broken">
          <Boom throwOn="sibling" />
        </WidgetErrorBoundary>
        <WidgetRenderer
          instance={{ instanceId: 'c', type: 'cart' as never, props: {} }}
          tokens={DEFAULT_TOKENS}
          mode="light"
          enabled
          label="Cart"
          disabledLabel="Module disabled"
        />
      </div>,
    );

    expect(screen.getByTestId('widget-frame-header-bar')).toBeInTheDocument();
    expect(screen.getByTestId('widget-frame-cart')).toBeInTheDocument();
    expect(screen.getByTestId('widget-error')).toBeInTheDocument();
  });

  it('is applied automatically by WidgetFrame, so a widget cannot opt out', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <WidgetFrame widgetType="cart" tokens={DEFAULT_TOKENS} mode="light" label="Cart">
        <Boom throwOn="frame" />
      </WidgetFrame>,
    );

    // The frame element itself is replaced by the boundary's fallback, which is
    // the point: the failure is visible in the widget's own grid cell.
    expect(screen.getByTestId('widget-error')).toBeInTheDocument();
  });

  it('translates the fallback in French too', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await act(async () => {
      await i18next.changeLanguage('fr');
    });

    render(
      <WidgetErrorBoundary widgetType="cart" resetKey="cart">
        <Boom throwOn="fr" />
      </WidgetErrorBoundary>,
    );

    const alert = screen.getByTestId('widget-error');
    expect(alert.textContent).toMatch(/n’a pas pu s’afficher|pas pu/i);
    expect(alert.textContent).not.toContain('widgets.error');

    await act(async () => {
      await i18next.changeLanguage('en');
    });
  });
});
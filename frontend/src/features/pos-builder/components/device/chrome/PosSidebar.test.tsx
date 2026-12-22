import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18n from 'i18next';

import '@/i18n/config';

import { registerBuilderI18n } from '../../../i18n/register';
import { PosSidebar } from './PosSidebar';
import { SIDEBAR_NAV_ITEMS } from './sidebarNav';

registerBuilderI18n();

afterEach(() => cleanup());

function renderRail(enabledModules: readonly string[]) {
  return render(
    <I18nextProvider i18n={i18n}>
      <PosSidebar enabledModules={enabledModules} />
    </I18nextProvider>,
  );
}

const items = () => screen.getAllByTestId(/^pos-sidebar-item-/);

/**
 * The rail is gated by the SAME `isModuleSetAvailable` the canvases use, so it
 * shows exactly the items the licence enables and can never disagree with the
 * previewed POS.
 */
describe('PosSidebar', () => {
  it('shows one item per always-available destination and marks the first active', () => {
    renderRail([]);

    const alwaysAvailable = SIDEBAR_NAV_ITEMS.filter((item) => !item.modules);
    expect(items()).toHaveLength(alwaysAvailable.length);
    expect(screen.getByTestId('pos-sidebar-item-dashboard')).toHaveAttribute(
      'data-pb-active',
      'true',
    );
  });

  it('reveals the module-gated items only when their modules are enabled', () => {
    renderRail([...new Set(SIDEBAR_NAV_ITEMS.flatMap((item) => item.modules ?? []))]);

    expect(items()).toHaveLength(SIDEBAR_NAV_ITEMS.length);
    expect(screen.getByTestId('pos-sidebar-item-kitchen')).toBeTruthy();
    expect(screen.getByTestId('pos-sidebar-item-tables')).toBeTruthy();
    expect(screen.getByTestId('pos-sidebar-item-inventory')).toBeTruthy();
    expect(screen.getByTestId('pos-sidebar-item-customers')).toBeTruthy();
  });

  it('hides a gated item whose module is absent', () => {
    renderRail(['inventory']);

    expect(screen.getByTestId('pos-sidebar-item-inventory')).toBeTruthy();
    expect(screen.queryByTestId('pos-sidebar-item-customers')).toBeNull();
  });

  it('lets the caller pick the active destination', () => {
    render(
      <I18nextProvider i18n={i18n}>
        <PosSidebar enabledModules={[]} activeId="reports" />
      </I18nextProvider>,
    );

    expect(screen.getByTestId('pos-sidebar-item-reports')).toHaveAttribute(
      'data-pb-active',
      'true',
    );
    expect(screen.getByTestId('pos-sidebar-item-dashboard')).not.toHaveAttribute('data-pb-active');
  });
});

describe('PosSidebar tone', () => {
  it('is the brand primary by default, and the design surface with a border and readable items when light', () => {
    render(
      <I18nextProvider i18n={i18n}>
        <PosSidebar enabledModules={[]} primaryColor="#1E5BC6" />
      </I18nextProvider>,
    );
    expect(screen.getByTestId('pos-sidebar')).toHaveAttribute('data-pb-tone', 'brand');
    expect(screen.getByTestId('pos-sidebar').style.background).toBe('rgb(30, 91, 198)');
    cleanup();

    for (const variant of ['rail', 'labeled', 'top'] as const) {
      render(
        <I18nextProvider i18n={i18n}>
          <PosSidebar enabledModules={[]} primaryColor="#1E5BC6" variant={variant} tone="light" />
        </I18nextProvider>,
      );
      const nav = screen.getByTestId('pos-sidebar');
      expect(nav).toHaveAttribute('data-pb-tone', 'light');
      // The design's surface (white in a light design, dark in a dark one), not a fixed white.
      expect(nav.style.background).toBe('var(--pb-surface)');
      expect(nav.className).not.toContain('text-white');
      // Inactive items are the muted grey, not white on white.
      expect(screen.getByTestId('pos-sidebar-item-sales').style.color).toBe('var(--pb-muted)');
      cleanup();
    }
  });
});

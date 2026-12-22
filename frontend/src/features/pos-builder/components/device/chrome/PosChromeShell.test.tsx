import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18n from 'i18next';

import '@/i18n/config';

import { registerBuilderI18n } from '../../../i18n/register';
import type { SidebarSide, SidebarVariant } from '../../../contract/shell';
import { PosChromeShell, type ChromeData } from './PosChromeShell';

registerBuilderI18n();
afterEach(() => cleanup());

const data: ChromeData = {
  businessName: 'Café Test',
  primaryColor: '#991818',
  footerText: 'Powered by Café Test',
  now: new Date(2026, 11, 10, 9, 0),
};

/** The order of the shell's two children inside the caller's flex row. */
function rowOrder(sidebar: SidebarVariant, side?: SidebarSide) {
  const { container } = render(
    <I18nextProvider i18n={i18n}>
      <div data-testid="row" className="flex">
        <PosChromeShell data={data} navigation={{ enabledModules: [] }} sidebar={sidebar} side={side}>
          <div data-testid="page" />
        </PosChromeShell>
      </div>
    </I18nextProvider>,
  );
  const row = container.querySelector('[data-testid="row"]')!;
  return [...row.children].map((child) => (child.getAttribute('data-testid') === 'pos-sidebar' ? 'nav' : 'page'));
}

describe('PosChromeShell sidebar side', () => {
  it('draws the sidebar before the page by default (every document saved before the side existed)', () => {
    expect(rowOrder('rail')).toEqual(['nav', 'page']);
    expect(screen.getByTestId('pos-sidebar')).toHaveAttribute('data-pb-side', 'left');
  });

  it.each(['rail', 'labeled'] as const)('draws the %s sidebar after the page on the right', (sidebar) => {
    expect(rowOrder(sidebar, 'right')).toEqual(['page', 'nav']);
    expect(screen.getByTestId('pos-sidebar')).toHaveAttribute('data-pb-side', 'right');
  });

  it('ignores the side for the top navigation (it sits under the header)', () => {
    expect(rowOrder('top', 'right')).toEqual(['page']);
    // The top bar is drawn inside the page column, under the header.
    expect(screen.getByTestId('pos-sidebar')).toHaveAttribute('data-pb-sidebar', 'top');
  });
});

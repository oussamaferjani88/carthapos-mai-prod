import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18n from 'i18next';

import '@/i18n/config';

import { registerBuilderI18n } from '../../../i18n/register';
import { PosFooter } from './PosFooter';

registerBuilderI18n();

afterEach(() => cleanup());

function renderFooter(props: Partial<Parameters<typeof PosFooter>[0]> = {}) {
  return render(
    <I18nextProvider i18n={i18n}>
      <PosFooter {...props} />
    </I18nextProvider>,
  );
}

describe('PosFooter', () => {
  it('renders the product line and the version', () => {
    renderFooter({ footerText: 'Powered by POS System', version: '2.1.0' });

    expect(screen.getByText('Powered by POS System')).toBeTruthy();
    expect(screen.getByTestId('pos-footer-version').textContent).toContain('2.1.0');
  });

  it('falls back to the i18n product line when none is supplied', () => {
    renderFooter();
    expect(screen.getByTestId('pos-footer').textContent).toContain(
      i18n.t('chrome.poweredBy', { ns: 'posBuilder' }),
    );
  });

  it('shows the online status by default', () => {
    renderFooter();
    expect(screen.getByTestId('pos-footer-status').textContent).toContain(
      i18n.t('chrome.online', { ns: 'posBuilder' }),
    );
  });

  it('switches the connectivity label when offline', () => {
    // M6: offline now reads 'Offline' (it used to repeat 'System online'; the editor
    // never draws the footer offline, the generated POS does).
    renderFooter({ online: false });
    expect(screen.getByTestId('pos-footer-status').textContent).toContain(
      i18n.t('chrome.systemOffline', { ns: 'posBuilder' }),
    );
  });
});

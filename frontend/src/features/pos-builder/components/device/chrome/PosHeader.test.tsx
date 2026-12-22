import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18n from 'i18next';

import '@/i18n/config';

import { registerBuilderI18n } from '../../../i18n/register';
import { PosHeader } from './PosHeader';

registerBuilderI18n();

afterEach(() => cleanup());

function renderHeader(props: Partial<Parameters<typeof PosHeader>[0]> = {}) {
  return render(
    <I18nextProvider i18n={i18n}>
      <PosHeader businessName="Le Gourmet" {...props} />
    </I18nextProvider>,
  );
}

describe('PosHeader', () => {
  it('paints the business name from props', () => {
    renderHeader();
    expect(screen.getByText('Le Gourmet')).toBeTruthy();
  });

  it('draws the logo image only when a logo is provided', () => {
    renderHeader();
    expect(screen.queryByTestId('pos-header-logo')).toBeNull();
    expect(screen.getByTestId('pos-header-logo-placeholder').textContent).toMatch(/^\p{Lu}$/u);
    cleanup();

    renderHeader({ logo: 'data:image/png;base64,AAAA' });
    const logo = screen.getByTestId('pos-header-logo');
    expect(logo.getAttribute('src')).toBe('data:image/png;base64,AAAA');
    expect(screen.queryByTestId('pos-header-logo-placeholder')).toBeNull();
  });

  it('never renders the portal-preview-only "Prévisualisation" pill', () => {
    renderHeader();
    expect(screen.queryByText(/prévisualisation|preview mode/i)).toBeNull();
    expect(screen.queryByText(/démo|demo/i)).toBeNull();
  });

  it('shows the online status and the signed-in user', () => {
    renderHeader({ userName: 'Admin Principal', userRole: 'admin' });

    expect(screen.getByTestId('pos-header-status')).toBeTruthy();
    expect(screen.getByText('Admin Principal')).toBeTruthy();
    expect(screen.getByText('admin')).toBeTruthy();
    // Initials of the display name.
    expect(screen.getByTestId('pos-header-avatar').textContent).toBe('AP');
  });
});

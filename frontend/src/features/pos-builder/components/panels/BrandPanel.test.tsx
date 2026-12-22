import { describe, expect, it, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import '@/i18n/config';

import { BuilderProvider } from '../../store/BuilderProvider';
import { useBuilderState } from '../../store/builderContext';
import { currentDocument } from '../../store/reducer';
import i18next from 'i18next';
import type { LayoutDocument } from '../../contract/layoutDocument';
import { docV1 } from '../../test/docV1';
import { POS_CURRENCIES, POS_LANGUAGES } from './brandOptions';
import { BrandPanel } from './BrandPanel';

afterEach(() => cleanup());

let latestDocument: LayoutDocument | null = null;
let historyLength = 0;

function Probe() {
  const state = useBuilderState();
  latestDocument = currentDocument(state);
  historyLength = state.history.past.length;
  return null;
}

function renderBrand() {
  return render(
    <BuilderProvider document={docV1()}>
      <BrandPanel />
      <Probe />
    </BuilderProvider>,
  );
}

const nameInput = () => screen.getByLabelText(i18next.t('posBuilder:brand.name')) as HTMLInputElement;
const titleInput = () =>
  screen.getByLabelText(i18next.t('posBuilder:brand.appTitle')) as HTMLInputElement;
const addressInput = () =>
  screen.getByLabelText(i18next.t('posBuilder:brand.address')) as HTMLInputElement;
const phoneInput = () =>
  screen.getByLabelText(i18next.t('posBuilder:brand.phone')) as HTMLInputElement;
const emailInput = () =>
  screen.getByLabelText(i18next.t('posBuilder:brand.email')) as HTMLInputElement;
const websiteInput = () =>
  screen.getByLabelText(i18next.t('posBuilder:brand.website')) as HTMLInputElement;
const taxIdInput = () =>
  screen.getByLabelText(i18next.t('posBuilder:brand.taxId')) as HTMLInputElement;
const taxRateInput = () =>
  screen.getByLabelText(i18next.t('posBuilder:brand.taxRate')) as HTMLInputElement;

const base = () => latestDocument?.tokens.business;
const locale = () => latestDocument?.tokens.locale;

const PNG = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00);

/** jsdom refuses a programmatic `files` write, so stub the property first. */
function pickLogo(file: File) {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
}

describe('BrandPanel', () => {
  it('shows the document brand values in the form', () => {
    renderBrand();
    expect(nameInput().value).toBe(docV1().tokens.business.name);
    expect(titleInput().value).toBe(docV1().tokens.business.appTitle);
  });

  it('commits a business name edit on blur and makes it undoable', () => {
    renderBrand();
    const input = nameInput();
    fireEvent.change(input, { target: { value: '  Chez Amine Bis  ' } });
    // While typing the document is untouched.
    expect(base()?.name).toBe(docV1().tokens.business.name);
    fireEvent.blur(input);
    // Trimmed, and written to the tokens the widgets read.
    expect(base()?.name).toBe('Chez Amine Bis');
    expect(historyLength).toBeGreaterThan(0);
  });

  it('reverts an emptied name and explains why', () => {
    renderBrand();
    const input = nameInput();
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.blur(input);
    expect(base()?.name).toBe(docV1().tokens.business.name);
    expect(input.value).toBe(docV1().tokens.business.name);
    expect(screen.getByText(i18next.t('posBuilder:brand.nameError'))).toBeTruthy();
  });

  it('offers exactly the POS-supported currencies', () => {
    renderBrand();
    const select = screen.getByLabelText(
      i18next.t('posBuilder:brand.currency'),
    ) as HTMLSelectElement;
    const options = [...select.options].map((option) => option.value);
    expect(options).toEqual(['TND', 'EUR', 'USD', 'GBP', 'CHF']);
    expect(options).toEqual(POS_CURRENCIES);
  });

  it('writes a currency choice into the locale tokens', () => {
    renderBrand();
    const select = screen.getByLabelText(
      i18next.t('posBuilder:brand.currency'),
    ) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'TND' } });
    expect(latestDocument?.tokens.locale.currency).toBe('TND');
  });

  it('offers exactly the POS-supported languages', () => {
    renderBrand();
    const select = screen.getByLabelText(
      i18next.t('posBuilder:brand.language'),
    ) as HTMLSelectElement;
    expect([...select.options].map((option) => option.value)).toEqual(['fr', 'en', 'es', 'de']);
    expect([...select.options].map((option) => option.value)).toEqual(POS_LANGUAGES);
  });

  it('writes a language choice into the locale tokens', () => {
    renderBrand();
    const select = screen.getByLabelText(
      i18next.t('posBuilder:brand.language'),
    ) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'en' } });
    expect(latestDocument?.tokens.locale.language).toBe('en');
  });

  it('accepts a real PNG and stores it as an image data URI', async () => {
    renderBrand();
    pickLogo(new File([PNG], 'logo.png', { type: 'image/png' }));

    await waitFor(() =>
      expect(base()?.logo.startsWith('data:image/png;base64,')).toBe(true),
    );
    // The preview paints the stored logo; nothing else may render a data URI.
    expect(
      [...document.querySelectorAll('img')].some((img) =>
        img.getAttribute('src')?.startsWith('data:image/png'),
      ),
    ).toBe(true);
  });

  it('rejects an HTML file disguised as an image with a readable message', async () => {
    renderBrand();
    const html = new TextEncoder().encode('<html><body>not-an-image</body></html>');
    pickLogo(new File([html], 'logo.png', { type: 'image/png' }));

    await waitFor(() =>
      expect(screen.getByText(i18next.t('posBuilder:brand.errors.header'))).toBeTruthy(),
    );
    // An invalid upload never reaches the tokens.
    expect(base()?.logo).toBe(docV1().tokens.business.logo);
  });

  it('removes an uploaded logo back to the blank default', async () => {
    renderBrand();
    pickLogo(new File([PNG], 'logo.png', { type: 'image/png' }));
    await waitFor(() => expect(base()?.logo.startsWith('data:image/png')).toBe(true));

    fireEvent.click(screen.getByRole('button', { name: i18next.t('posBuilder:brand.logoRemove') }));
    expect(base()?.logo).toBe('');
  });

  it('commits address and tax id edits with no format validation', () => {
    renderBrand();
    fireEvent.change(addressInput(), { target: { value: '  12 Rue de la Paix  ' } });
    fireEvent.blur(addressInput());
    expect(base()?.address).toBe('12 Rue de la Paix');

    fireEvent.change(taxIdInput(), { target: { value: '12345678900000' } });
    fireEvent.blur(taxIdInput());
    expect(base()?.taxId).toBe('12345678900000');
  });

  it('commits a valid phone number and rejects an invalid one', () => {
    renderBrand();
    fireEvent.change(phoneInput(), { target: { value: '+216 71 000 000' } });
    fireEvent.blur(phoneInput());
    expect(base()?.phone).toBe('+216 71 000 000');

    fireEvent.change(phoneInput(), { target: { value: 'not a phone number' } });
    fireEvent.blur(phoneInput());
    expect(base()?.phone).toBe('+216 71 000 000');
    expect(screen.getByText(i18next.t('posBuilder:brand.phoneError'))).toBeTruthy();
  });

  it('commits a valid email and rejects an invalid one', () => {
    renderBrand();
    fireEvent.change(emailInput(), { target: { value: 'contact@example.tn' } });
    fireEvent.blur(emailInput());
    expect(base()?.email).toBe('contact@example.tn');

    fireEvent.change(emailInput(), { target: { value: 'not-an-email' } });
    fireEvent.blur(emailInput());
    expect(base()?.email).toBe('contact@example.tn');
    expect(screen.getByText(i18next.t('posBuilder:brand.emailError'))).toBeTruthy();
  });

  it('commits a valid website and rejects an invalid one', () => {
    renderBrand();
    fireEvent.change(websiteInput(), { target: { value: 'https://example.tn' } });
    fireEvent.blur(websiteInput());
    expect(base()?.website).toBe('https://example.tn');

    fireEvent.change(websiteInput(), { target: { value: 'not a url' } });
    fireEvent.blur(websiteInput());
    expect(base()?.website).toBe('https://example.tn');
    expect(screen.getByText(i18next.t('posBuilder:brand.websiteError'))).toBeTruthy();
  });

  it('commits a valid tax rate and reverts an out-of-range one', () => {
    renderBrand();
    fireEvent.change(taxRateInput(), { target: { value: '7.5' } });
    fireEvent.blur(taxRateInput());
    expect(locale()?.taxRate).toBe(7.5);

    fireEvent.change(taxRateInput(), { target: { value: '150' } });
    fireEvent.blur(taxRateInput());
    expect(locale()?.taxRate).toBe(7.5);
    expect(screen.getByText(i18next.t('posBuilder:brand.taxRateError'))).toBeTruthy();
  });
});
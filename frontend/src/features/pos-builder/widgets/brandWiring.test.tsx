// Imports the real app i18n config first — `react-i18next` only binds to the
// global instance through `initReactI18next`, which that module calls.
import '@/i18n/config';

import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';

import { DEFAULT_TOKENS, type DesignTokens } from '../contract/designTokens';
import { registerBuilderI18n, resetBuilderI18nForTests } from '../i18n/register';
import { brandLogoFromBytes, businessInitials } from '../utils/brandUpload';
import { WidgetRenderer } from './WidgetRenderer';

/**
 * BRAND-WIRING TESTS.
 *
 * The builder's brand values live in `tokens.business.*`, and the two widget
 * types that display them (`header-bar`, `logo-image`) must consume those
 * tokens — proof that editing business name / app title / logo in the Brand
 * panel really changes what a client sees.
 */

const PNG_BYTES = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00);
const LOGO_URI = brandLogoFromBytes({ name: 'logo.png', type: 'image/png', bytes: PNG_BYTES });

/** An offensive-looking SVG, deliberately given image semantics. */
const SVG_SCRIPT = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect/></svg>',
);
const SVG_LOGO = brandLogoFromBytes({
  name: 'logo.svg',
  type: 'image/svg+xml',
  bytes: SVG_SCRIPT,
});

interface BrandedWidgetProps {
  readonly type: 'header-bar' | 'logo-image';
  readonly props?: Record<string, unknown>;
  readonly tokens?: DesignTokens;
}

function renderWidget({ type, props = {}, tokens = DEFAULT_TOKENS }: BrandedWidgetProps) {
  return render(
    <WidgetRenderer
      instance={{ instanceId: 'branded', type, props }}
      tokens={tokens}
      mode="light"
      enabled
      label={`${type} label`}
      disabledLabel="Module disabled"
    />,
  );
}

describe('header-bar consumes brand tokens', () => {
  beforeAll(() => {
    registerBuilderI18n();
  });
  afterEach(() => {
    resetBuilderI18nForTests();
    document.body.innerHTML = '';
  });

  it('renders business name and app title from the tokens', () => {
    const { container } = renderWidget({ type: 'header-bar', props: { showBusinessName: true, showAppTitle: true } });
    expect(container.textContent).toContain(DEFAULT_TOKENS.business.name);
    expect(container.textContent).toContain(DEFAULT_TOKENS.business.appTitle);
  });

  it('changes the rendered identity when the brand changes', () => {
    const renamed: DesignTokens = {
      ...DEFAULT_TOKENS,
      business: { ...DEFAULT_TOKENS.business, name: 'Renamed Coffeeshop', appTitle: 'René POS' },
    };
    const { container } = renderWidget({ type: 'header-bar', tokens: renamed, props: { showBusinessName: true, showAppTitle: true } });
    expect(container.textContent).toContain('Renamed Coffeeshop');
    expect(container.textContent).toContain('René POS');
    expect(container.textContent).not.toContain(DEFAULT_TOKENS.business.name);
  });

  it('falls back to mock identity when tokens are empty (defensive)', () => {
    const empty: DesignTokens = {
      ...DEFAULT_TOKENS,
      business: { ...DEFAULT_TOKENS.business, name: '', appTitle: '' },
    };
    const { container } = renderWidget({ type: 'header-bar', tokens: empty });
    expect(container.textContent).toContain('Chez Amine');
  });
});

describe('logo-image consumes brand tokens', () => {
  beforeAll(() => {
    registerBuilderI18n();
  });
  afterEach(() => {
    resetBuilderI18nForTests();
    document.body.innerHTML = '';
  });

  it('renders the initials chip derived from the business name when no logo is set', () => {
    const { container } = renderWidget({ type: 'logo-image' });
    expect(container.textContent).toContain(businessInitials(DEFAULT_TOKENS.business.name));
    expect(container.querySelector('img')).toBeNull();
  });

  it('changes the chip when the business name changes', () => {
    const renamed: DesignTokens = {
      ...DEFAULT_TOKENS,
      business: { ...DEFAULT_TOKENS.business, name: 'Café du Matin' },
    };
    const { container } = renderWidget({ type: 'logo-image', tokens: renamed });
    // First two words → "Café" + "du" → CD (the rule is spelled out in
    // `businessInitials`, not a stopword filter).
    expect(container.textContent).toContain('CD');
  });

  it('renders an uploaded logo as <img> with the exact data URI', () => {
    if (LOGO_URI.status !== 'ok') throw new Error('fixture must parse');
    const tokens: DesignTokens = {
      ...DEFAULT_TOKENS,
      business: { ...DEFAULT_TOKENS.business, logo: LOGO_URI.dataUri },
    };
    const { container } = renderWidget({ type: 'logo-image', tokens });
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img!.getAttribute('src')).toBe(LOGO_URI.dataUri);
    expect(img!.getAttribute('alt')).toBe('');
    expect(container.querySelector('span[aria-hidden]')).toBeNull();
  });

  it('honours objectFit on the real element', () => {
    if (LOGO_URI.status !== 'ok') throw new Error('fixture must parse');
    const tokens: DesignTokens = {
      ...DEFAULT_TOKENS,
      business: { ...DEFAULT_TOKENS.business, logo: LOGO_URI.dataUri },
    };
    const { container } = renderWidget({ type: 'logo-image', tokens, props: { fit: 'cover' } });
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect((img!.style as { objectFit?: string }).objectFit).toBe('cover');
  });

  it('NEVER inlines an SVG markup payload — it must stay inside an <img> src', () => {
    if (SVG_LOGO.status !== 'ok') throw new Error('fixture must parse');
    const tokens: DesignTokens = {
      ...DEFAULT_TOKENS,
      business: { ...DEFAULT_TOKENS.business, logo: SVG_LOGO.dataUri },
    };
    const { container } = renderWidget({ type: 'logo-image', tokens });
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    // The raw SVG text (including the <script>) is inside the src ATTRIBUTE
    // only, base64-encoded, never emitted as markup.
    expect(container.querySelector('svg')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
    const src = img!.getAttribute('src')!;
    expect(src.startsWith('data:image/svg+xml;base64,')).toBe(true);
    const decoded = Buffer.from(src.split(',')[1]!, 'base64').toString('utf8');
    expect(decoded).toContain('<script>');
  });

  it('refuses to fetch an external network logo — non-URI values render as the chip', () => {
    const tokens: DesignTokens = {
      ...DEFAULT_TOKENS,
      business: { ...DEFAULT_TOKENS.business, logo: 'https://evil.example.com/logo.png' },
    };
    const { container } = renderWidget({ type: 'logo-image', tokens });
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain(businessInitials(DEFAULT_TOKENS.business.name));
  });
});
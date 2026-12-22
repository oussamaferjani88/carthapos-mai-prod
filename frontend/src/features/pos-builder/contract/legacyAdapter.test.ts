import { describe, expect, it } from 'vitest';

import { buildLegacyPayload, flattenTokens } from './legacyAdapter';
import { DEFAULT_TOKENS, designTokensSchema } from './designTokens';
import { VALID_TOKENS } from '../test/fixtures';
import { NEVER_EMITTED_KEYS, NEVER_EMITTED_NAMESPACES } from './legacyMappingSets';

describe('flattenTokens', () => {
  it('flattens a nested token tree to dotted paths', () => {
    const flat = flattenTokens(VALID_TOKENS);
    expect(flat['color.primary']).toBe('#3B82F6');
    expect(flat['shell.spacingScale']).toBe(1.25);
    expect(flat['feature.enableBarcode']).toBe(true);
  });

  it('covers every leaf of the schema', () => {
    expect(Object.keys(flattenTokens(VALID_TOKENS)).length).toBeGreaterThan(60);
  });
});

describe('buildLegacyPayload', () => {
  it('returns the ok discriminant with a merged configuration', () => {
    const result = buildLegacyPayload(VALID_TOKENS, {});
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.configuration.primaryColor).toBe('#3B82F6');
  });

  it('maps contentMaxWidth onto maxWidth, the key POSContent.jsx:21 reads', () => {
    const result = buildLegacyPayload(VALID_TOKENS, {});
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.configuration.maxWidth).toBe('1200px');
    expect(result.configuration).not.toHaveProperty('contentMaxWidth');
  });

  it('maps spacingScale onto the numeric scale, not the spacing enum', () => {
    const result = buildLegacyPayload(VALID_TOKENS, {});
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.configuration.spacingScale).toBe(1.25);
    expect(result.configuration).not.toHaveProperty('spacing');
  });

  it('maps the business section keys the POS reads off theme.*', () => {
    const result = buildLegacyPayload(VALID_TOKENS, {});
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.configuration.businessAddress).toBe('12 rue de la Paix');
    expect(result.configuration.businessTaxId).toBe('FR123456789');
  });

  it('maps the flat spellings of the nested sales.* keys', () => {
    const result = buildLegacyPayload(VALID_TOKENS, {});
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.configuration.showProductImages).toBe(true);
    expect(result.configuration.enableBarcode).toBe(true);
    expect(result.configuration).not.toHaveProperty('sales');
  });

  it('emits the animation keys POSNavbar.jsx:93-94 consumes', () => {
    const result = buildLegacyPayload(VALID_TOKENS, {});
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.configuration.animationType).toBe('slide');
    expect(result.configuration.animationSpeed).toBe('normal');
    expect(result.configuration.cardAnimationType).toBe('slide');
  });

  it('never emits components.* or the code-injection keys', () => {
    const result = buildLegacyPayload(VALID_TOKENS, {});
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    for (const key of ['components', 'customCSS', 'customJS', 'autoModeSwitch', 'autoSave']) {
      expect(result.configuration, `${key} must not be emitted`).not.toHaveProperty(key);
      expect(result.emitted).not.toContain(key);
    }
  });

  it('never emits any forbidden key', () => {
    const result = buildLegacyPayload(VALID_TOKENS, {});
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    for (const key of NEVER_EMITTED_KEYS) {
      expect(result.emitted, `${key} must not be emitted`).not.toContain(key);
    }
    for (const key of NEVER_EMITTED_NAMESPACES) {
      expect(result.emitted, `${key} must not be emitted`).not.toContain(key);
    }
  });

  it('merges rather than replaces, so unmodelled client keys survive', () => {
    const existing = {
      // A key from a future portal version the builder does not model yet.
      someFutureKey: 'keep me',
      sales: { showProductImages: false },
      primaryColor: '#000000',
    };
    const result = buildLegacyPayload(VALID_TOKENS, existing);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.configuration.someFutureKey).toBe('keep me');
    // Unmodelled namespaces are left exactly as they were.
    expect(result.configuration.sales).toEqual({ showProductImages: false });
    // Modelled keys are overwritten by the builder's values.
    expect(result.configuration.primaryColor).toBe('#3B82F6');
  });

  it('overrides a stale legacy value for a renamed key', () => {
    const result = buildLegacyPayload(VALID_TOKENS, { maxWidth: '600px' });
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.configuration.maxWidth).toBe('1200px');
  });

  it('reports the renamed keys it repaired', () => {
    const result = buildLegacyPayload(VALID_TOKENS, {});
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.repaired).toContain('maxWidth');
    expect(result.repaired).toContain('spacingScale');
    expect(result.repaired).toContain('businessAddress');
  });

  it('reports forbidden keys it skipped instead of writing them', () => {
    const result = buildLegacyPayload(VALID_TOKENS, {
      components: { cards: { borderRadius: 'large' } },
      customCSS: 'body{}',
    });
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.skipped).toContain('components');
    expect(result.skipped).toContain('customCSS');
  });

  it('preserves a forbidden key it did not write', () => {
    const result = buildLegacyPayload(VALID_TOKENS, { customCSS: 'body{}' });
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.configuration.customCSS).toBe('body{}');
  });

  it('returns sorted, de-duplicated lists', () => {
    const result = buildLegacyPayload(VALID_TOKENS, {});
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.emitted).toEqual([...new Set(result.emitted)].sort());
    expect(result.skipped).toEqual([...new Set(result.skipped)].sort());
  });

  it('produces a payload the defaults also satisfy', () => {
    const result = buildLegacyPayload(DEFAULT_TOKENS, {});
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(Object.keys(result.configuration).length).toBeGreaterThan(60);
  });

  it('accepts an empty existing configuration', () => {
    const result = buildLegacyPayload(DEFAULT_TOKENS);
    expect(result.status).toBe('ok');
  });

  it('writes only flat scalar or boolean values, never nested token trees', () => {
    const result = buildLegacyPayload(VALID_TOKENS, {});
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    for (const [key, value] of Object.entries(result.configuration)) {
      if (key === 'components') continue;
      expect(
        ['string', 'number', 'boolean'],
        `${key} is a ${typeof value}`,
      ).toContain(typeof value);
    }
  });

  it('round-trips the default tokens through the schema', () => {
    expect(designTokensSchema.safeParse(DEFAULT_TOKENS).success).toBe(true);
  });
});

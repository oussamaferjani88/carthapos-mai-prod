import { describe, expect, it } from 'vitest';

import {
  DEFAULT_TOKENS,
  TOKEN_PATHS,
  UNMAPPED_TOKEN_PATHS,
  UNSCHEMAED_TOKEN_PATHS,
  animationSpeedSchema,
  designTokensSchema,
  shadowIntensitySchema,
} from './designTokens';
import { LEGACY_CONFIG_MAPPING } from './legacyMapping';
import {
  DEFAULT_DISAGREEMENT_KEYS,
  EMITTED_CONFIG_KEYS,
  EMITTED_TOKEN_PATHS,
  NEVER_EMITTED_KEYS,
  NEVER_EMITTED_NAMESPACES,
  SKIPPED_TOKEN_PATHS,
  PORTAL_POS_DISAGREEMENTS,
  RENAMED_CONFIG_KEYS,
  REPORTED_DISAGREEMENTS,
  RENAMED_TOKEN_PATHS,
  SHADOW_INTENSITIES,
  SHADOW_INTENSITY_SCALE,
  TOKEN_TO_EMIT,
  isNeverEmittedKey,
} from './legacyMappingSets';

describe('designTokens schema', () => {
  it('accepts the defaults', () => {
    const parsed = designTokensSchema.safeParse(DEFAULT_TOKENS);
    expect(parsed.success).toBe(true);
  });

  it('accepts the test fixture', () => {
    expect(designTokensSchema.safeParse(DEFAULT_TOKENS).success).toBe(true);
  });

  it('rejects a malformed hex color', () => {
    const tokens = structuredClone(DEFAULT_TOKENS);
    tokens.color.primary = 'not-a-color';
    const parsed = designTokensSchema.safeParse(tokens);
    expect(parsed.success).toBe(false);
  });

  it('rejects a non-positive spacingScale', () => {
    const tokens = structuredClone(DEFAULT_TOKENS);
    tokens.shell.spacingScale = 0;
    expect(designTokensSchema.safeParse(tokens).success).toBe(false);
  });

  it('rejects an out-of-range taxRate', () => {
    const tokens = structuredClone(DEFAULT_TOKENS);
    tokens.locale.taxRate = 120;
    expect(designTokensSchema.safeParse(tokens).success).toBe(false);
  });

  it('strips unknown token groups', () => {
    const parsed = designTokensSchema.safeParse({ ...DEFAULT_TOKENS, legacy: { a: 1 } });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).not.toHaveProperty('legacy');
    }
  });

  it('does not expose the removed unread portal keys', () => {
    for (const key of ['headingFontSize', 'cardPadding', 'showBrand', 'hoverEffects', 'buttonStyle']) {
      expect(TOKEN_PATHS.some((path) => path.endsWith(`.${key}`))).toBe(false);
    }
  });
});

describe('shadowIntensity (decision 3)', () => {
  it('accepts all five values the POS resolves', () => {
    for (const value of ['none', 'light', 'medium', 'large', 'heavy']) {
      expect(shadowIntensitySchema.safeParse(value).success).toBe(true);
    }
  });

  it('rejects anything else', () => {
    expect(shadowIntensitySchema.safeParse('extreme').success).toBe(false);
    expect(shadowIntensitySchema.safeParse('').success).toBe(false);
  });

  it('exposes the exact numeric scale mapThemeForApplier applies', () => {
    expect(SHADOW_INTENSITY_SCALE).toEqual({
      none: 0,
      light: 0.5,
      medium: 1,
      large: 1.5,
      heavy: 2,
    });
  });

  it('exposes five intensities so the inspector can offer all five', () => {
    expect(SHADOW_INTENSITIES).toHaveLength(5);
  });
});

describe('animationSpeed', () => {
  it('accepts the three speeds POSConfiguration maps', () => {
    for (const value of ['slow', 'normal', 'fast']) {
      expect(animationSpeedSchema.safeParse(value).success).toBe(true);
    }
  });
});

describe('mapping table integrity', () => {
  it('has no token in the schema that lacks a mapping row', () => {
    expect(UNMAPPED_TOKEN_PATHS).toEqual([]);
  });

  it('has no mapping row whose token is missing from the schema', () => {
    expect(UNSCHEMAED_TOKEN_PATHS).toEqual([]);
  });

  it('emits each flat key at most once', () => {
    const counts = new Map<string, number>();
    for (const key of EMITTED_CONFIG_KEYS) counts.set(key, (counts.get(key) ?? 0) + 1);
    for (const [key, count] of counts) {
      expect(count, `${key} emitted ${count} times`).toBe(1);
    }
  });

  it('has no duplicate token paths', () => {
    expect(new Set(EMITTED_TOKEN_PATHS).size).toBe(EMITTED_TOKEN_PATHS.length);
  });

  it('names a real pos-template consumer for every emitted key', () => {
    for (const row of LEGACY_CONFIG_MAPPING) {
      if (row.emit === null) continue;
      expect(
        row.consumer,
        `${row.emit} must cite a consumer file:line`,
      ).toMatch(/^src\/.*\.(js|jsx|cjs|mjs):\d+$/);
    }
  });

  it('marks dropped portal-only keys with no consumer', () => {
    for (const row of LEGACY_CONFIG_MAPPING) {
      if (row.tier !== 'portal-only') continue;
      expect(row.consumer, `${String(row.note)} must not cite a consumer`).toBe('no consumer');
      expect(row.emit).toBeNull();
      // A dropped row may still name a token the builder owns (e.g.
      // controls.buttonSize) so the adapter skips it deliberately instead of
      // reporting a missing mapping. It must never be emitted either way.
      if (row.token !== null) {
        expect(
          SKIPPED_TOKEN_PATHS.has(row.token),
          `${row.token} must be an explicitly skipped token`,
        ).toBe(true);
      }
    }
  });

  it('pins the exact set of never-emitted keys, derived from the table', () => {
    // Every key that used to be listed by hand in NEVER_EMITTED_KEYS must still
    // be covered, so dropping a row can never silently re-enable a dead key.
    for (const key of [
      'autoModeSwitch', 'autoSave', 'customCSS', 'customJS', 'brandWatermark',
      'splashScreen', 'previewDevice', 'responsiveMode', 'statsCardStyle',
      'showQuickActions', 'widgetSizes', 'headingFontSize', 'cardPadding',
      'showNavbarBrand', 'animationsDuration', 'hoverEffects', 'buttonStyle',
      'buttonHoverEffect', 'cardStyle', 'cardCornerRadius', 'cardShadow',
      'tableStyle', 'tableRowHover', 'tableCompactMode', 'modalStyle',
      'requireLogin', 'sessionTimeout', 'showUserInfo', 'allowGuestMode',
      'allowRefunds', 'allowDiscounts', 'allowPriceOverride',
      'requireManagerApproval', 'highContrast', 'largeText', 'reduceMotion',
      'imageOptimization', 'cacheData', 'numberFormat', 'receiptShowLogo',
      'receiptShowQRCode', 'receiptPaperWidth', 'receiptQRContent',
      'receiptCopies', 'receiptShowBusinessInfo', 'buttonSize', 'spacing',
      'components',
    ]) {
      expect(NEVER_EMITTED_KEYS, `${key} must stay pinned as never-emitted`).toContain(key);
    }
  });

  it('pins the never-emitted namespaces, derived from the table', () => {
    for (const key of [
      'components', 'sales', 'inventory', 'reports', 'customCSS', 'customJS',
    ]) {
      expect(NEVER_EMITTED_NAMESPACES, `${key} must stay a forbidden namespace`).toContain(key);
    }
  });

  it('keeps both never-emit lists sorted and free of duplicates', () => {
    expect(NEVER_EMITTED_KEYS).toEqual([...new Set(NEVER_EMITTED_KEYS)].sort());
    expect(NEVER_EMITTED_NAMESPACES).toEqual([...new Set(NEVER_EMITTED_NAMESPACES)].sort());
  });

  it('never emits a forbidden key', () => {
    for (const key of EMITTED_CONFIG_KEYS) {
      expect(isNeverEmittedKey(key), `${key} must not be emitted`).toBe(false);
    }
  });

  it('never emits the forbidden namespaces', () => {
    for (const namespace of NEVER_EMITTED_NAMESPACES) {
      expect(isNeverEmittedKey(namespace)).toBe(true);
    }
  });

  it('omits components.* and the code-injection keys', () => {
    for (const key of ['components', 'customCSS', 'customJS', 'autoModeSwitch', 'autoSave']) {
      expect(EMITTED_CONFIG_KEYS).not.toContain(key);
      expect(isNeverEmittedKey(key)).toBe(true);
    }
  });

  it('emits maxWidth, not contentMaxWidth (POSContent.jsx:21 reads maxWidth)', () => {
    expect(EMITTED_CONFIG_KEYS).toContain('maxWidth');
    expect(EMITTED_CONFIG_KEYS).not.toContain('contentMaxWidth');
  });

  it('emits spacingScale, not spacing (useThemeApplier.js:189 needs a number)', () => {
    expect(EMITTED_CONFIG_KEYS).toContain('spacingScale');
    expect(EMITTED_CONFIG_KEYS).not.toContain('spacing');
  });

  it('emits the animation keys POSNavbar.jsx:93-94 consumes', () => {
    for (const key of ['animationType', 'animationSpeed']) {
      expect(EMITTED_CONFIG_KEYS).toContain(key);
    }
  });

  it('emits the card-animation keys POSConfiguration.js:278-319 consumes', () => {
    for (const key of ['cardAnimations', 'cardAnimationType', 'cardAnimationSpeed']) {
      expect(EMITTED_CONFIG_KEYS).toContain(key);
    }
  });

  it('emits the flat spellings of the nested sales.* keys', () => {
    expect(EMITTED_CONFIG_KEYS).toContain('showProductImages');
    expect(EMITTED_CONFIG_KEYS).toContain('enableBarcode');
    expect(isNeverEmittedKey('sales')).toBe(true);
  });

  it('maps every token path to exactly one flat key', () => {
    for (const path of EMITTED_TOKEN_PATHS) {
      expect(TOKEN_TO_EMIT.has(path), `${path} missing from TOKEN_TO_EMIT`).toBe(true);
    }
  });
});

describe('portal/POS disagreements (reported in Phase 7)', () => {
  it('records the known name and section mismatches as renamed rows', () => {
    for (const key of [
      'maxWidth',
      'spacingScale',
      'businessAddress',
      'businessPhone',
      'businessEmail',
      'businessWebsite',
      'businessTaxId',
      'receiptHeader',
      'receiptFooter',
      'printReceiptAuto',
      'showProductImages',
      'enableBarcode',
    ]) {
      expect(RENAMED_CONFIG_KEYS, `${key} must be reported as renamed`).toContain(key);
    }
  });

  it('explains every renamed row with a note', () => {
    for (const row of PORTAL_POS_DISAGREEMENTS) {
      expect(row.note, `${String(row.emit)} needs a note`).toBeTruthy();
    }
  });

  it('flags contentMaxWidth and spacingScale as renamed', () => {
    expect(RENAMED_TOKEN_PATHS.has('shell.contentMaxWidth')).toBe(true);
    expect(RENAMED_TOKEN_PATHS.has('shell.spacingScale')).toBe(true);
  });

  it('separately records the default-value disagreements', () => {
    for (const key of ['secondaryColor', 'accentColor', 'fontWeight']) {
      expect(DEFAULT_DISAGREEMENT_KEYS, `${key} default mismatch`).toContain(key);
    }
    // Resolved: the portal now defaults to the POS's own Tunisian values (TND, after, 19 %).
    for (const key of ['currency', 'currencyPosition', 'taxRate']) {
      expect(DEFAULT_DISAGREEMENT_KEYS, `${key} now agrees`).not.toContain(key);
    }
  });

  it('does not confuse a default disagreement with a renamed key', () => {
    // `secondaryColor` is spelled identically on both sides; only the fallback
    // value differs. It must not appear in RENAMED_CONFIG_KEYS.
    expect(RENAMED_CONFIG_KEYS).not.toContain('secondaryColor');
    expect(DEFAULT_DISAGREEMENT_KEYS).not.toContain('maxWidth');
  });

  it('reports the union of both disagreement kinds, sorted and unique', () => {
    expect(REPORTED_DISAGREEMENTS).toEqual([...new Set(REPORTED_DISAGREEMENTS)].sort());
    for (const key of ['maxWidth', 'secondaryColor']) {
      expect(REPORTED_DISAGREEMENTS).toContain(key);
    }
  });
});

describe('NEVER_EMITTED_KEYS', () => {
  it('contains no key the adapter actually emits', () => {
    for (const key of NEVER_EMITTED_KEYS) {
      expect(EMITTED_CONFIG_KEYS, `${key} is both emitted and forbidden`).not.toContain(key);
    }
  });

  it('covers the portal-only keys with no POS consumer', () => {
    for (const key of [
      'headingFontSize',
      'cardPadding',
      'showNavbarBrand',
      'cardStyle',
      'tableStyle',
      'modalStyle',
      'buttonStyle',
      'statsCardStyle',
      'widgetSizes',
      'responsiveMode',
    ]) {
      expect(NEVER_EMITTED_KEYS).toContain(key);
    }
  });
});

import { describe, expect, it } from 'vitest';

import { DEFAULT_TOKENS } from '../contract/designTokens';
import {
  applyPreset,
  assertPresetContrast,
  assertPresetValid,
  presetTargetGroups,
  THEME_PRESETS,
} from './themePresets';
import { FONT_OPTIONS, fontStackFor } from '../widgets/tokens';

/**
 * Presets are shipped as trusted data: the panel applies them with one gesture
 * and labels them AA-safe, so every one must parse under the token schema AND
 * pass the four main-pair contrast checks. A colour tweak that breaks either
 * contract fails here, before a client ever sees it.
 */

describe('theme presets are valid', () => {
  it.each(THEME_PRESETS.map((preset) => [preset.id, preset] as const))(
    '%s applies to a full token set without schema errors',
    (_id, preset) => {
      expect(() => assertPresetValid(applyPreset(DEFAULT_TOKENS, preset))).not.toThrow();
    },
  );
});

describe('theme presets pass AA contrast', () => {
  // The on-primary pair is checked for every preset because white text on
  // primary is exactly what the POS renders (LogoImage chip, HeaderBar chip).
  it.each(THEME_PRESETS.map((preset) => [preset.id, preset] as const))(
    '%s passes all four main contrast pairs (AA >= 4.5)',
    (_id, preset) => {
      expect(() => assertPresetContrast(applyPreset(DEFAULT_TOKENS, preset))).not.toThrow();
    },
  );
});

describe('applyPreset', () => {
  it('merges group-wise over the current tokens without touching other groups', () => {
    const preset = THEME_PRESETS[0]!;
    const applied = applyPreset(DEFAULT_TOKENS, preset);
    const groups = Object.keys(preset.overrides) as Array<keyof typeof preset.overrides>;

    for (const group of groups) {
      const values = preset.overrides[group] as Record<string, unknown>;
      expect({ ...applied[group] }).toEqual(expect.objectContaining(values));
    }

    // Groups the look does not name pass through bit-for-bit.
    for (const group of ['business', 'locale', 'receipt', 'feature', 'nav']) {
      expect(applied[group as keyof typeof applied]).toEqual(DEFAULT_TOKENS[group as keyof typeof applied]);
    }
  });

  it('is fixed-point when applied twice (idempotent)', () => {
    const preset = THEME_PRESETS[0]!;
    const once = applyPreset(DEFAULT_TOKENS, preset);
    expect(applyPreset(once, preset)).toEqual(once);
  });

  it('does not mutate the input tokens', () => {
    const snapshot = { ...DEFAULT_TOKENS, color: { ...DEFAULT_TOKENS.color } };
    const preset = THEME_PRESETS[0]!;
    applyPreset(DEFAULT_TOKENS, preset);
    expect(DEFAULT_TOKENS).toEqual(snapshot);
  });
});

describe('presetTargetGroups', () => {
  it('reports the groups a preset actually overrides, in order', () => {
    for (const preset of THEME_PRESETS) {
      const groups = presetTargetGroups(preset);
      expect(groups.length).toBeGreaterThan(0);
      for (const group of groups) {
        expect(Object.keys(preset.overrides)).toContain(group);
      }
    }
  });
});

describe('every preset ships accessible i18n keys', () => {
  // Key suffixes only — the parity/gallery checks assert the strings exist.
  it('each preset carries a label and a description key', () => {
    for (const preset of THEME_PRESETS) {
      expect(preset.labelKey).toBeTruthy();
      expect(preset.descriptionKey).toBeTruthy();
    }
  });
});
describe('theme preset fonts', () => {
  // Regression: "Restaurant vibrant" used Courier New, so applying it rendered the
  // whole POS preview in a typewriter face. No look may resolve to monospace, and
  // every stack must end in a readable generic family (sans-serif, or serif for the
  // deliberately bookish Georgia looks).
  it.each(THEME_PRESETS.map((preset) => [preset.id, preset] as const))(
    '%s never resolves to a monospace stack',
    (_id, preset) => {
      const stack = fontStackFor(applyPreset(DEFAULT_TOKENS, preset).typography.fontFamily);
      expect(stack).not.toMatch(/monospace/i);
      expect(stack).toMatch(/(?:^|,\s*)(sans-serif|serif)$/);
    },
  );

  it('the vibrant restaurant look is a sans-serif', () => {
    const preset = THEME_PRESETS.find((entry) => entry.id === 'vibrant-restaurant')!;
    expect(fontStackFor(applyPreset(DEFAULT_TOKENS, preset).typography.fontFamily)).toMatch(/sans-serif$/);
  });

  it('no font option, even if chosen by hand, falls back to monospace', () => {
    for (const option of FONT_OPTIONS) expect(option.stack).not.toMatch(/monospace/i);
    // An unknown value falls back to the Inter stack.
    expect(fontStackFor('Comic Neue Typewriter')).toMatch(/^'Inter'.*sans-serif$/);
  });
});

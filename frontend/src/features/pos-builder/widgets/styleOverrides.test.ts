import { describe, expect, it } from 'vitest';

import { styleOverrideSchema, visibilityRuleSchema, timeRangeSchema, visibilitySchema } from '../contract/layoutDocument';
import { hexColorExtendedSchema } from '../contract/designTokens';
import { styleOverrideVars, roleVariable } from './styleOverrides';

/**
 * The single CSS-variable helper and the strict-hex surface of the style and
 * visibility schemas.
 *
 * The override vocabulary is deliberately tiny and hostile to injection: colour
 * is a THEME ROLE or a strict hex, nothing else. A CSS string like
 * `url(javascript:…)`, a `var()` reference, a bare colour name or anything with
 * braces/spaces must be refused BEFORE it can reach a stylesheet — that is the
 * guarantee these tests pin down.
 */

describe('styleOverrideVars', () => {
  it('returns nothing when there is no override', () => {
    expect(styleOverrideVars(undefined)).toEqual({});
  });

  it('maps a colour role to its --pb-* variable', () => {
    expect(styleOverrideVars({ textColor: 'muted' })).toEqual({ '--pb-text': 'var(--pb-muted)' });
  });

  it('special-cases background to --pb-bg', () => {
    expect(roleVariable('background')).toBe('--pb-bg');
    expect(styleOverrideVars({ backgroundColor: 'background' }, { '--pb-bg': '#FAFAFA' })).toMatchObject({
      '--pb-bg': '#FAFAFA',
      '--pb-surface': '#FAFAFA',
    });
  });

  it('passes a strict hex through unchanged', () => {
    expect(styleOverrideVars({ textColor: '#ff00aa' })).toEqual({ '--pb-text': '#ff00aa' });
    expect(styleOverrideVars({ backgroundColor: '#ff00aa88' })).toMatchObject({
      '--pb-bg': '#ff00aa88',
      '--pb-surface': '#ff00aa88',
    });
  });

  it('maps numeric fields to px names and presets', () => {
    const vars = styleOverrideVars({ radius: 8, padding: 4, fontWeight: 700, shadow: 'large' });
    expect(vars).toEqual({
      '--pb-radius': '8px',
      '--pb-pad': '4px',
      '--pb-font-weight': '700',
      '--pb-shadow': '0 8px 20px 0 rgb(0 0 0 / 0.16)',
    });
  });

  it('also writes textAlign as the frame text-align, because no widget reads --pb-text-align', () => {
    const vars = styleOverrideVars({ textAlign: 'center' });
    expect(vars).toEqual({ '--pb-text-align': 'center', textAlign: 'center' });
  });

  it('only emits the fields that are set', () => {
    expect(styleOverrideVars({ radius: 2 })).toEqual({ '--pb-radius': '2px' });
  });
});

/** The hostile strings that must never survive the hex schema. */
const HOSTILE = [
  'url(javascript:alert(1))',
  'expression(alert(1))',
  'var(--pb-primary)',
  'GREEN',
  'red',
  'currentColor',
  '#ff0000; background: url(javascript:alert(1))',
  '#f00 */',
  "{ color: 'red' }",
  ' ',
  '' +
    '',
];

describe('strict hex surface', () => {
  it('accepts #rgb, #rgba, #rrggbb and #rrggbbaa', () => {
    for (const hex of ['#f00', '#f00a', '#ff0000', '#ff0000aa']) {
      expect(hexColorExtendedSchema.safeParse(hex).success, hex).toBe(true);
      expect(hexColorExtendedSchema.safeParse(hex.toUpperCase()).success, hex).toBe(true);
    }
  });

  it('rejects every injection-shaped string', () => {
    for (const value of HOSTILE) {
      expect(hexColorExtendedSchema.safeParse(value).success, value).toBe(false);
    }
    expect(hexColorExtendedSchema.safeParse('#12').success).toBe(false);
    expect(hexColorExtendedSchema.safeParse('#12345').success).toBe(false);
    expect(hexColorExtendedSchema.safeParse('#123456789').success).toBe(false);
  });

  it('styleOverrideSchema routes the same paths', () => {
    expect(styleOverrideSchema.safeParse({ textColor: '#ff00aa88' }).success).toBe(true);
    expect(styleOverrideSchema.safeParse({ backgroundColor: 'muted' }).success).toBe(true);
    expect(styleOverrideSchema.safeParse({ textColor: 'url(javascript:alert(1))' }).success).toBe(
      false,
    );
    expect(styleOverrideSchema.safeParse({ textColor: 'var(--pb-primary)' }).success).toBe(false);
    expect(styleOverrideSchema.safeParse({ textColor: 'GREEN' }).success).toBe(false);
    expect(styleOverrideSchema.safeParse({ backgroundColor: 'GREEN' }).success).toBe(false);
  });

  it('bounds the numeric fields', () => {
    expect(styleOverrideSchema.safeParse({ radius: -1 }).success).toBe(false);
    expect(styleOverrideSchema.safeParse({ radius: 25 }).success).toBe(false);
    expect(styleOverrideSchema.safeParse({ padding: 25 }).success).toBe(false);
    expect(styleOverrideSchema.safeParse({ fontWeight: 650 }).success).toBe(false);
    expect(styleOverrideSchema.safeParse({ textAlign: 'justify' }).success).toBe(false);
  });

  it('rejects an empty colour role list', () => {
    expect(visibilityRuleSchema.safeParse({ kind: 'role', values: [] }).success).toBe(false);
    expect(visibilityRuleSchema.safeParse({ kind: 'orderType', values: [] }).success).toBe(false);
  });

  it('rejects a zero-length time window', () => {
    expect(
      timeRangeSchema.safeParse({ from: { h: 9, m: 0 }, to: { h: 9, m: 0 } }).success,
    ).toBe(false);
    // 23:00 - 23:00 the same day is still zero length, even though 23:00 -> 23:00
    // interpreted as a crossing-midnight window would be 23:59 long.
    expect(
      timeRangeSchema.safeParse({ from: { h: 23, m: 0 }, to: { h: 23, m: 0 } }).success,
    ).toBe(false);
  });

  it('accepts a legitimate crossing-midnight window', () => {
    expect(timeRangeSchema.safeParse({ from: { h: 22, m: 0 }, to: { h: 2, m: 0 } }).success).toBe(
      true,
    );
  });

  it('bounds the rule count per widget', () => {
    const oneRule = [{ kind: 'module', module: 'tables' } as const];
    expect(visibilitySchema.safeParse(oneRule).success).toBe(true);
    const eight = Array.from({ length: 8 }, () => ({ kind: 'module', module: 'tables' } as const));
    expect(visibilitySchema.safeParse(eight).success).toBe(true);
    const nine = Array.from({ length: 9 }, () => ({ kind: 'module', module: 'tables' } as const));
    expect(visibilitySchema.safeParse(nine).success).toBe(false);
  });
});
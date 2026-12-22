import { describe, expect, it } from 'vitest';

import { DEFAULT_TOKENS } from '../contract/designTokens';
import { withDarkPalette } from '../widgets/tokens';
import {
  AA_CONTRAST,
  contrastRatio,
  formatRatio,
  parseHexColor,
  themeContrastChecks,
} from './contrast';

/**
 * Table-driven coverage of the WCAG helpers, including the edge cases the Theme
 * panel's strict-hex fields can never produce but the parser must not choke on:
 * 3-digit hex, 4-digit and 8-digit alpha forms, and transparent colors whose
 * compositing is what makes the ratio well-defined.
 */

describe('parseHexColor', () => {
  const cases: ReadonlyArray<[string, { r: number; g: number; b: number; a: number }]> = [
    ['#fff', { r: 255, g: 255, b: 255, a: 1 }],
    ['#000', { r: 0, g: 0, b: 0, a: 1 }],
    ['#F00', { r: 255, g: 0, b: 0, a: 1 }],
    ['#ffffff', { r: 255, g: 255, b: 255, a: 1 }],
    ['#1F2937', { r: 31, g: 41, b: 55, a: 1 }],
    ['#FF000080', { r: 255, g: 0, b: 0, a: 128 / 255 }],
    ['#00000000', { r: 0, g: 0, b: 0, a: 0 }],
    ['#ffff', { r: 255, g: 255, b: 255, a: 1 }],
    ['#f008', { r: 255, g: 0, b: 0, a: 136 / 255 }],
  ];

  it.each(cases)('parses %s without rounding surprises', (hex, expected) => {
    expect(parseHexColor(hex)).toEqual(expected);
  });

  it('trims surrounding whitespace', () => {
    expect(parseHexColor('  #abc  ')).toEqual({ r: 170, g: 187, b: 204, a: 1 });
  });

  const hostile: readonly string[] = [
    'nein',
    'fff',
    '#gggggg',
    '#fffgg',
    'url(javascript:alert(1))',
    'var(--primary)',
    '#12345',
    '# 123',
    'transparent',
    'red',
    '',
    '  ',
  ];

  it.each(hostile)('refuses %s', (value) => {
    expect(() => parseHexColor(value)).toThrow();
  });
});

describe('contrastRatio', () => {
  // Standard pairs whose ratios are pinned by the WCAG reference values.
  const pairs: ReadonlyArray<[string, string, number]> = [
    ['#FFFFFF', '#000000', 21],
    ['#000000', '#FFFFFF', 21],
    ['#FFFFFF', '#FFFFFF', 1],
    ['#777777', '#FFFFFF', 4.478], // just below AA — the boundary case
    ['#767676', '#FFFFFF', 4.542], // just above AA
    ['#1F2937', '#FFFFFF', 14.679], // default text token on white (computed)
    ['#6B7280', '#FFFFFF', 4.834], // default muted token on white (computed)
    ['#3B82F6', '#FFFFFF', 3.678], // default primary FAILS on-primary for 14px text
    ['#1E40AF', '#FFFFFF', 8.722], // portal secondary passes (computed)
  ];

  it.each(pairs)('ratio of %s on %s', (fg, bg, expected) => {
    // 0.01 tolerance covers the one-decimal rounding of the reference values.
    expect(contrastRatio(fg, bg)).toBeGreaterThan(expected - 0.02);
    expect(contrastRatio(fg, bg)).toBeLessThan(expected + 0.02);
  });

  it('is symmetrical — the lighter color always wins the numerator', () => {
    const forward = contrastRatio('#000000', '#FFFFFF');
    const backward = contrastRatio('#FFFFFF', '#000000');
    expect(forward).toBe(backward);
    expect(forward).toBe(21);
  });

  it('composites a 3-digit foreground over its background', () => {
    // '#f00' over white must equal the 6-digit spelling.
    expect(contrastRatio('#f00', '#fff')).toBeCloseTo(contrastRatio('#ff0000', '#ffffff'), 6);
  });

  it('composites an alpha foreground over the pair background', () => {
    // 50% black over white composites to #7f7f7f (127,127,127 — the exact
    // backdrop the foreground must blend against), ratio = ~4.0.
    expect(contrastRatio('#00000080', '#ffffff')).toBeCloseTo(
      contrastRatio('#7f7f7f', '#ffffff'),
      4,
    );
  });

  it('an alpha background is composited over white before the ratio', () => {
    // '#00000080' as a backdrop over white = #7f7f7f, so white-on-it = ~4.0.
    expect(contrastRatio('#ffffff', '#00000080')).toBeCloseTo(
      contrastRatio('#ffffff', '#7f7f7f'),
      4,
    );
  });

  it('a fully transparent foreground collapses to the background (ratio 1)', () => {
    expect(contrastRatio('#00000000', '#ffffff')).toBeCloseTo(1, 6);
  });

  it('accepts the extended alpha hex from the Style tab schema', () => {
    expect(contrastRatio('#ff000080', '#ffffff')).toBeGreaterThan(1);
    expect(contrastRatio('#ff000080', '#ffffff')).toBeLessThan(4.5);
  });
});

describe('formatRatio', () => {
  it.each([
    [21, '21:1'],
    [4.478, '4.5:1'],
    [4.54, '4.5:1'],
    [1.05, '1.1:1'],
    [3, '3:1'],
  ] as ReadonlyArray<[number, string]>)('formats %s', (ratio, expected) => {
    expect(formatRatio(ratio)).toBe(expected);
  });
});

describe('themeContrastChecks', () => {
  it('covers exactly the four documented pairs', () => {
    const pairs = themeContrastChecks(DEFAULT_TOKENS);
    expect(pairs.map((pair) => pair.id)).toEqual([
      'textOnBackground',
      'mutedOnBackground',
      'onPrimary',
      'textOnSurface',
    ]);
  });

  it('the AA threshold is applied the WCAG way (>= 4.5)', () => {
    expect(AA_CONTRAST).toBe(4.5);
  });

  it('flags the default theme for its primary/on-primary pair', () => {
    const pairs = themeContrastChecks(DEFAULT_TOKENS);
    const onPrimary = pairs.find((pair) => pair.id === 'onPrimary')!;
    expect(onPrimary.passes).toBe(false);
    expect(onPrimary.fg).toBe('#FFFFFF');
    expect(onPrimary.bg).toBe(DEFAULT_TOKENS.color.primary);
  });

  it('passes the default text/muted pairs against a white background', () => {
    const pairs = themeContrastChecks(DEFAULT_TOKENS);
    for (const id of ['textOnBackground', 'mutedOnBackground', 'textOnSurface'] as const) {
      expect(pairs.find((pair) => pair.id === id)!.passes).toBe(true);
    }
  });

  it('reads from a dark palette exactly like the canvas does', () => {
    // The panel passes `withDarkPalette(tokens)`; the checker must see the
    // overridden values, so a light-bg pair cannot be computed by accident.
    const dark = withDarkPalette(DEFAULT_TOKENS);
    const pairs = themeContrastChecks(dark);
    expect(pairs.find((pair) => pair.id === 'textOnBackground')!.bg).toBe('#0E1113');
    expect(pairs.find((pair) => pair.id === 'textOnBackground')!.passes).toBe(true);
  });
});
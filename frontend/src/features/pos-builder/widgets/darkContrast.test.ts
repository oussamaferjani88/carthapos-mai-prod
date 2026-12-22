import { describe, expect, it } from 'vitest';

import { contrastRatio } from '../utils/contrast';
import { DEFAULT_TOKENS } from '../contract/designTokens';
import { tokenVariables, DARK_PRESET_OVERRIDES } from './tokens';

/**
 * The dark palette's colour pairs, pinned in unit form (the browser audit is
 * e2e-builder/dark.e2e.spec.ts). Every pair a widget paints as text on the dark cards,
 * or as text on a fill, reaches WCAG AA (4.5:1).
 */

const dark = tokenVariables(DEFAULT_TOKENS, { mode: 'dark' });
const light = tokenVariables(DEFAULT_TOKENS, { mode: 'light' });
const get = (vars: Record<string, string>, name: string): string => vars[name] ?? '';
const card = DARK_PRESET_OVERRIDES.cardBackground!;
const page = DARK_PRESET_OVERRIDES.background!;

/** `color-mix(in srgb, <hex> <p>%, #FFFFFF)` resolved the way the browser does. */
function mixWithWhite(value: string): string {
  const match = value.match(/color-mix\(in srgb, (#[0-9A-Fa-f]{6}) (\d+)%, #FFFFFF\)/);
  if (!match) return value;
  const [, hex, pct] = match;
  const p = Number(pct) / 100;
  const channel = (i: number) => Math.round(parseInt(hex!.slice(1 + i * 2, 3 + i * 2), 16) * p + 255 * (1 - p));
  return `#${[0, 1, 2].map((i) => channel(i).toString(16).padStart(2, '0')).join('')}`;
}

describe('dark palette contrast', () => {
  it.each(['--pb-success', '--pb-danger', '--pb-info', '--pb-warning'] as const)('%s on the cards and the page', (name) => {
    expect(contrastRatio(get(dark, name), card)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(get(dark, name), page)).toBeGreaterThanOrEqual(4.5);
  });

  it('Sombre keeps the brand colour, with a label that reads on it (3:1, large bold text), even a pale one', () => {
    expect(get(dark, '--pb-primary')).toBe(DEFAULT_TOKENS.color.primary);
    for (const primary of [DEFAULT_TOKENS.color.primary, '#FDE047', '#0F766E']) {
      const vars = tokenVariables({ ...DEFAULT_TOKENS, color: { ...DEFAULT_TOKENS.color, primary } }, { mode: 'dark' });
      expect(contrastRatio(get(vars, '--pb-on-primary'), primary), primary).toBeGreaterThanOrEqual(3);
    }
  });

  it('a theme that is already dark keeps its own colours in Sombre', () => {
    const color = { ...DEFAULT_TOKENS.color, background: '#1A1030', cardBackground: '#2A1B4A', text: '#F5F0FF' };
    expect(get(tokenVariables({ ...DEFAULT_TOKENS, color }, { mode: 'dark' }), '--pb-bg')).toBe('#1A1030');
  });

  it('a theme that is already dark gets the dark states even when « Clair » is asked for', () => {
    const color = { ...DEFAULT_TOKENS.color, background: '#0C0E11', cardBackground: '#171A1F', text: '#F3F1EC' };
    const vars = tokenVariables({ ...DEFAULT_TOKENS, color }, { mode: 'light' });
    for (const name of ['--pb-success', '--pb-danger', '--pb-info', '--pb-warning']) {
      expect(contrastRatio(get(vars, name), '#171A1F'), name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('the primary used as text (prices, KPI values, chart lines) on the cards', () => {
    expect(contrastRatio(mixWithWhite(get(dark, '--pb-primary-text')), card)).toBeGreaterThanOrEqual(4.5);
  });

  it('the secondary used as text (quick actions, secondary KPIs) on the cards', () => {
    expect(contrastRatio(get(dark, '--pb-secondary-text'), card)).toBeGreaterThanOrEqual(4.5);
  });

  it('text on a danger fill (the keypad C)', () => {
    expect(contrastRatio(get(dark, '--pb-on-danger'), get(dark, '--pb-danger'))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(get(light, '--pb-on-danger'), get(light, '--pb-danger'))).toBeGreaterThanOrEqual(4.5);
  });

  it('the light palette keeps its raw colours for the text variants', () => {
    expect(get(light, '--pb-primary-text')).toBe(DEFAULT_TOKENS.color.primary);
    expect(get(light, '--pb-secondary-text')).toBe(DEFAULT_TOKENS.color.secondary);
  });
});

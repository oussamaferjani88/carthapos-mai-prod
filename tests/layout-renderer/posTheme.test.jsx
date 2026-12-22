/**
 * The POS's one colour system (pos-template/src/theme/posTheme.js): every page reads the
 * variables it sets on <html>, so these tests pin what a client's design turns into,
 * light and dark, and that every text/fill pair it produces is readable.
 */
import { describe, expect, it } from 'vitest';
import { tokenVariables } from '../../pos-template/src/vendor/pos-ui/features/pos-builder/widgets/tokens.ts';
import { DEFAULT_TOKENS } from '../../pos-template/src/vendor/pos-ui/features/pos-builder/contract/designTokens.ts';
import {
  posThemeVars, applyPosTheme, colorsFromConfig, appearanceFor, contrast, onColor, readableOn, mix, widgetVars, resolvedTokens, DEFAULT_COLORS,
} from '../../pos-template/src/theme/posTheme';

const designWith = (color, extra = {}) => ({ layout: { document: { tokens: { color, ...extra } } } });

const LIGHT = { primary: '#7C2D12', secondary: '#334155', accent: '#CA8A04', background: '#F4EDE4', text: '#1F2937', muted: '#6B7280', cardBackground: '#FFFFFF', cardBorder: '#E5D8C8' };
const DARK = { primary: '#2DD4BF', secondary: '#20262A', accent: '#F59E0B', background: '#0E1113', text: '#E8ECEC', muted: '#A3AEB3', cardBackground: '#171B1E', cardBorder: '#2A3135' };

/** Every text colour the POS puts on a fill, with that fill. */
const pairs = (v) => [
  ['foreground on card', v['--foreground'], v['--card']],
  ['foreground on background', v['--foreground'], v['--background']],
  ['muted text on card', v['--muted-foreground'], v['--card']],
  ['muted text on muted fill', v['--muted-foreground'], v['--muted']],
  ['primary text on card', v['--primary-text'], v['--card']],
  ['success on its soft fill', v['--success'], v['--success-soft']],
  ['warning on its soft fill', v['--warning'], v['--warning-soft']],
  ['danger on its soft fill', v['--destructive'], v['--destructive-soft']],
  ['info on its soft fill', v['--info'], v['--info-soft']],
  ['on danger', v['--destructive-foreground'], v['--destructive']],
];

describe('the POS colour system', () => {
  it('takes the design document\'s colours first, then the legacy theme, then Comptoir', () => {
    expect(colorsFromConfig(designWith(LIGHT)).primary).toBe('#7C2D12');
    expect(colorsFromConfig({ theme: { primaryColor: '#1D4ED8' } }).primary).toBe('#1D4ED8');
    expect(colorsFromConfig({})).toEqual(DEFAULT_COLORS);
    // A broken value never reaches the CSS.
    expect(colorsFromConfig(designWith({ ...LIGHT, primary: 'red; background:url(x)' })).primary).toBe(DEFAULT_COLORS.primary);
  });

  it('a light design is light, a dark palette is dark, and the appearance setting wins', () => {
    expect(appearanceFor(designWith(LIGHT))).toBe('light');
    expect(appearanceFor(designWith(DARK))).toBe('dark');
    expect(appearanceFor({ ...designWith(LIGHT), theme: { appearance: 'dark' } })).toBe('dark');
    expect(appearanceFor({ theme: { appearance: 'auto' } }, undefined, true)).toBe('dark');
    expect(appearanceFor({ theme: { appearance: 'auto' } }, undefined, false)).toBe('light');
  });

  it.each([
    ['a light design', designWith(LIGHT)],
    ['a dark design', designWith(DARK)],
    ['a light design shown in dark mode', { ...designWith(LIGHT), theme: { appearance: 'dark' } }],
    ['the defaults', {}],
    ['a pale primary (yellow)', designWith({ ...LIGHT, primary: '#FDE047' })],
  ])('%s: every text it produces reads on its fill (>= 4.5:1)', (_name, config) => {
    const { vars } = posThemeVars(config);
    for (const [label, text, fill] of pairs(vars)) {
      expect({ label, ratio: Number(contrast(text, fill).toFixed(2)) }).toEqual({ label, ratio: expect.any(Number) });
      expect(contrast(text, fill)).toBeGreaterThanOrEqual(4.5);
    }
    // A button label on the brand colour: large and bold, WCAG's 3:1.
    expect(contrast(vars['--primary-foreground'], vars['--primary'])).toBeGreaterThanOrEqual(3);
  });

  it('a light design in dark mode keeps its brand colour on a dark base', () => {
    const { mode, vars } = posThemeVars({ ...designWith(LIGHT), theme: { appearance: 'dark' } });
    expect(mode).toBe('dark');
    expect(vars['--primary']).toBe('#7C2D12');
    expect(vars['--background']).toBe('#0E1113');
    // The dark brown can't be TEXT on the dark cards: its text version is lightened.
    expect(vars['--primary-text']).not.toBe('#7C2D12');
  });

  it('sets the variables and the dark class on <html>, and nothing else', () => {
    const root = document.documentElement;
    applyPosTheme(designWith(DARK), root, { prefersDark: false });
    expect(root.classList.contains('dark')).toBe(true);
    expect(root.style.getPropertyValue('--card')).toBe('#171B1E');
    expect(root.style.colorScheme).toBe('dark');
    applyPosTheme(designWith(LIGHT), root, { prefersDark: false });
    expect(root.classList.contains('dark')).toBe(false);
    // Tailwind's own --color-primary (= var(--primary)) is never overwritten.
    expect(root.style.getPropertyValue('--color-primary')).toBe('');
  });

  it('the design blocks get the same palette (the client\'s brand kept in dark)', () => {
    const tokens = { color: { ...LIGHT } };
    const fake = (t, { mode }) => ({ '--pb-primary': t.color.primary, '--pb-surface': t.color.cardBackground, '--pb-success': mode });
    const config = { ...designWith(LIGHT), theme: { appearance: 'dark' } };
    const vars = widgetVars(config, tokens, fake);
    expect(vars['--pb-primary']).toBe('#7C2D12');
    expect(vars['--pb-surface']).toBe('#171B1E');
    expect(vars['--pb-success']).toBe('#4ADE80');
    expect(resolvedTokens(config, tokens).color.background).toBe('#0E1113');
  });

  it('a theme that is itself dark stays dark, whatever the appearance says', () => {
    const asked = { layout: { document: { appearance: 'light', tokens: { color: DARK } } } };
    expect(appearanceFor(asked)).toBe('dark');
    expect(posThemeVars(asked).vars['--success']).toBe('#4ADE80');
  });

  // The editor's preview must be the till: same dark base, same brand colour, same text on it.
  it.each([['light', LIGHT], ['dark', DARK]])('a %s theme in Sombre: the editor shows the colours the POS uses', (_name, color) => {
    const tokens = { ...DEFAULT_TOKENS, color };
    const editor = tokenVariables(tokens, { mode: 'dark' });
    const { vars } = posThemeVars({ layout: { document: { appearance: 'dark', tokens } } });
    expect([editor['--pb-bg'], editor['--pb-surface'], editor['--pb-border'], editor['--pb-text'], editor['--pb-muted'], editor['--pb-primary'], editor['--pb-on-primary']])
      .toEqual([vars['--background'], vars['--card'], vars['--border'], vars['--foreground'], vars['--muted-foreground'], vars['--primary'], vars['--primary-foreground']]);
  });

  it('small helpers', () => {
    expect(onColor('#0F766E')).toBe('#FFFFFF');
    expect(onColor('#FDE047')).toBe('#111416');
    expect(mix('#000000', '#FFFFFF', 0.5)).toBe('#808080');
    expect(contrast(readableOn('#7C2D12', '#171B1E'), '#171B1E')).toBeGreaterThanOrEqual(4.5);
  });
});

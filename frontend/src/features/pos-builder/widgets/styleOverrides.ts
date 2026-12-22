import type { CSSProperties } from 'react';

import type { ColorRole } from '../contract/widgetDefinition';
import type { WidgetStyleOverride } from '../contract/layoutDocument';
import { contrastRatio } from '../utils/contrast';
import { DARK_STATUS_COLORS, SHADOW_PX } from './tokens';

/**
 * THE SINGLE CSS-VARIABLE HELPER for widget style overrides.
 *
 * A `WidgetStyleOverride` is applied by turning its fields back into the SAME
 * `--pb-*` variables `tokenVariables` emits, so a widget that already styles
 * itself from the theme inherits its override for free — no widget component has
 * to learn a second styling vocabulary. A widget frame merges this DIFF over its
 * theme variables, so an override REPLACES one key, it never multiplies, and a
 * widget with no override renders exactly as before.
 *
 * Two lookup rules keep the palette honest:
 *  - a colour ROLE maps to its `--pb-<role>` variable (with `background`
 *    special-cased to `--pb-bg`, matching `tokenVariables`);
 *  - a strict HEX string passes through unchanged (the schema has already
 *    rejected `url(javascript:…)` and friends).
 *
 * `textAlign` cannot ride `--pb-text-align` alone — no widget resolves it — so it
 * is ALSO written as the frame's `text-align`, which is real CSS and visibly
 * aligns inline text. It stays in the variable set so a POS renderer can apply it
 * the same way without a JS step.
 */

/** Role name -> the `--pb-*` variable that paints it. */
export function roleVariable(role: ColorRole): string {
  return role === 'background' ? '--pb-bg' : `--pb-${role}`;
}

/**
 * The override's contribution: CSS variables + an optional frame `text-align`.
 * Empty object when `style` is absent, so frames can spread it unconditionally
 * over their theme variables.
 */
export function styleOverrideVars(
  style: WidgetStyleOverride | undefined,
  theme: Readonly<Record<string, string>> = {},
): CSSProperties {
  if (style === undefined) return {};

  const vars: Record<string, string> = {};

  if (style.textColor !== undefined) {
    vars['--pb-text'] = colorValue(style.textColor, theme);
  }
  if (style.backgroundColor !== undefined) {
    const fill = colorValue(style.backgroundColor, theme);
    // The card itself is drawn on the surface; the page colour is only its inner fields.
    vars['--pb-surface'] = fill;
    vars['--pb-bg'] = fill;
    // The styles that are filled (or bare) by nature take the colour chosen instead of theirs.
    vars['--pb-fill'] = fill;
    Object.assign(vars, readableOn(fill, style.textColor === undefined, vars['--pb-text'], theme));
  }
  if (style.radius !== undefined) {
    vars['--pb-radius'] = `${style.radius}px`;
  }
  if (style.shadow !== undefined) {
    vars['--pb-shadow'] = SHADOW_PX[style.shadow];
  }
  if (style.padding !== undefined) {
    vars['--pb-pad'] = `${style.padding}px`;
  }
  if (style.fontWeight !== undefined) {
    vars['--pb-font-weight'] = String(style.fontWeight);
  }
  if (style.textAlign !== undefined) {
    vars['--pb-text-align'] = style.textAlign;
  }

  return { ...vars, ...(style.textAlign === undefined ? {} : { textAlign: style.textAlign }) };
}

/**
 * What is written on a coloured card stays readable without a second choice: text in the
 * theme's colour while it can be read there, else white or near black, and the theme's main
 * colour gives way when the card is that very colour (a price, the pay button).
 */
function readableOn(
  fill: string,
  chooseText: boolean,
  chosen: string | undefined,
  theme: Readonly<Record<string, string>>,
): Record<string, string> {
  const ratio = (color: string | undefined) => {
    try {
      return color === undefined ? 0 : contrastRatio(color, fill);
    } catch {
      return 0;
    }
  };
  if (!fill.startsWith('#')) return {};
  const out: Record<string, string> = {};
  const contrasting = ratio('#FFFFFF') >= ratio('#111416') ? '#FFFFFF' : '#111416';
  const own = theme['--pb-text'];
  const text = chooseText ? (own !== undefined && ratio(own) >= 4.5 ? own : contrasting) : (chosen ?? contrasting);
  if (chooseText) out['--pb-text'] = text;
  out['--pb-on-fill'] = text;
  if (ratio(theme['--pb-muted']) < 4.5) out['--pb-muted'] = `color-mix(in srgb, ${text} 78%, ${fill})`;
  if (text !== own) out['--pb-border'] = `color-mix(in srgb, ${text} 24%, ${fill})`;
  out['--pb-primary-text'] = ratio(theme['--pb-primary']) >= 3 ? theme['--pb-primary']! : text;
  if (ratio(theme['--pb-primary']) < 1.5) {
    out['--pb-primary'] = text;
    out['--pb-on-primary'] = fill;
  }
  for (const name of STATUS) {
    const usual = theme[`--pb-${name}`];
    if (ratio(usual) < 4.5) out[`--pb-${name}`] = ratio(DARK_STATUS_COLORS[name]) >= 4.5 ? DARK_STATUS_COLORS[name] : text;
  }
  return out;
}

const STATUS = ['success', 'danger', 'info', 'warning'] as const;

/** A role reads the theme's own value: the variable being replaced cannot refer to itself. */
function colorValue(value: ColorRole | string, theme: Readonly<Record<string, string>>): string {
  if (value.startsWith('#')) return value;
  const variable = roleVariable(value as ColorRole);
  return theme[variable] ?? `var(${variable})`;
}

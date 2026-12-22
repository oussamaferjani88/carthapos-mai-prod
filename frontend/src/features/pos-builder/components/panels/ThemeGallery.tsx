import { useRef, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderDispatch } from '../../store/builderContext';
import { useDesignTokens } from '../../store/selectors';
import { applyPreset, THEME_PRESETS, type ThemePreset } from '../../templates/themePresets';
import { useGestureIds } from '../canvas/useGestureIds';
import { isPresetApplied, themeApplyActions } from './themeActions';

const COLUMNS = 2;

/**
 * The theme gallery: every preset as a miniature POS drawn in its own colours.
 *
 * HOVER / FOCUS previews the theme on the canvas through `ui/setPreviewTokens`,
 * which is UI-only: never undoable, never dirty, never persisted. Leaving the card,
 * blurring it or pressing Escape clears the preview. CLICK / Enter applies it as
 * ONE undo entry (`themeApplyActions`, one gesture id for every group).
 *
 * The grid is one tab stop with roving focus: arrow keys move between cards (and
 * so preview them), Home / End jump to the ends.
 */
export interface ThemeGalleryProps {
  /**
   * Apply only the theme's COLOURS (the « Modèle et thème » panel: the model is the
   * style, a theme recolours it). Without it a preset also sets its corners, effects
   * and type, as it always did.
   */
  readonly colorsOnly?: boolean;
}

export function ThemeGallery({ colorsOnly = false }: ThemeGalleryProps = {}) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const tokens = useDesignTokens();
  const mintGestureId = useGestureIds();
  const cards = useRef<(HTMLButtonElement | null)[]>([]);
  const presets: readonly ThemePreset[] = colorsOnly
    ? THEME_PRESETS.map((preset) => ({ ...preset, overrides: { color: preset.overrides.color } }))
    : THEME_PRESETS;

  const appliedIndex = presets.findIndex((preset) => isPresetApplied(tokens, preset));
  const tabStop = appliedIndex >= 0 ? appliedIndex : 0;

  const preview = (preset: ThemePreset) =>
    dispatch({ type: 'ui/setPreviewTokens', tokens: applyPreset(tokens, preset) });
  const clear = () => dispatch({ type: 'ui/setPreviewTokens', tokens: null });
  const apply = (preset: ThemePreset) => {
    for (const action of themeApplyActions(tokens, preset, mintGestureId())) dispatch(action);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = index;
    if (event.key === 'ArrowRight') next = index + 1;
    else if (event.key === 'ArrowLeft') next = index - 1;
    else if (event.key === 'ArrowDown') next = index + COLUMNS;
    else if (event.key === 'ArrowUp') next = index - COLUMNS;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = presets.length - 1;
    else if (event.key === 'Escape') {
      clear();
      return;
    } else return;
    event.preventDefault();
    const clamped = Math.max(0, Math.min(presets.length - 1, next));
    cards.current[clamped]?.focus();
  };

  return (
    <div
      className="pbe-theme-grid"
      role="listbox"
      aria-label={t('appearance.themes')}
      data-testid="theme-gallery"
      onMouseLeave={clear}
    >
      {presets.map((preset, index) => {
        const color = applyPreset(tokens, preset).color;
        const applied = index === appliedIndex;
        const name = t(`theme.presets.${preset.labelKey}`);
        return (
          <button
            key={preset.id}
            ref={(node) => {
              cards.current[index] = node;
            }}
            type="button"
            role="option"
            aria-selected={applied}
            aria-label={applied ? `${name} — ${t('appearance.themeApplied')}` : name}
            title={t(`theme.presets.${preset.descriptionKey}`)}
            tabIndex={index === tabStop ? 0 : -1}
            className="pbe-theme-card"
            data-testid={`theme-card-${preset.id}`}
            data-applied={applied ? 'true' : undefined}
            onMouseEnter={() => preview(preset)}
            onMouseLeave={clear}
            onFocus={() => preview(preset)}
            onBlur={clear}
            onClick={() => apply(preset)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {/* The miniature: sidebar strip, header bar, two cards and a button. */}
            <span className="pbe-mini" aria-hidden style={{ background: color.background }}>
              <span className="pbe-mini-side" style={{ background: color.primary }} />
              <span className="pbe-mini-main">
                <span
                  className="pbe-mini-header"
                  style={{ background: color.cardBackground, borderColor: color.cardBorder }}
                />
                <span className="pbe-mini-cards">
                  <span style={{ background: color.cardBackground, borderColor: color.cardBorder }}>
                    <i style={{ background: color.text }} />
                    <i style={{ background: color.muted }} />
                  </span>
                  <span style={{ background: color.cardBackground, borderColor: color.cardBorder }}>
                    <i style={{ background: color.text }} />
                    <i style={{ background: color.muted }} />
                  </span>
                </span>
                <span className="pbe-mini-button" style={{ background: color.accent }} />
              </span>
              {applied ? (
                <span className="pbe-theme-check" data-testid={`theme-check-${preset.id}`}>
                  <Check />
                </span>
              ) : null}
            </span>
            <span className="pbe-theme-name">{name}</span>
          </button>
        );
      })}
    </div>
  );
}

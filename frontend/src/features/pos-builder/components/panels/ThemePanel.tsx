import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Check, RotateCcw, Sparkles } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

import { DEFAULT_TOKENS, type DesignTokens } from '../../contract/designTokens';
import type { ColorRole } from '../../contract/widgetDefinition';
import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderDispatch } from '../../store/builderContext';
import { useDesignTokens, useEffectiveTokens, usePreviewMode } from '../../store/selectors';
import {
  applyPreset,
  assertPresetContrast,
  assertPresetValid,
  presetTargetGroups,
  THEME_PRESETS,
  type ThemePreset,
} from '../../templates/themePresets';
import { formatRatio, themeContrastChecks } from '../../utils/contrast';
import { FONT_OPTIONS, withDarkPalette } from '../../widgets/tokens';
import { useGestureIds } from '../canvas/useGestureIds';
import { ConfirmDialog } from '../common/ConfirmDialog';

/**
 * The Theme panel: the look the POS emits, plus the canvas preview pipe.
 *
 * TWO VIEWS OF THE PALETTE. `useDesignTokens()` is what the fields EDIT (a
 * preset hover must not hijack an editor), while `useEffectiveTokens()` is what
 * the CANVAS shows — so a hovered preset previews on the canvas while the form
 * below still reads the real document. Contrast warnings therefore evaluate the
 * effective palette, dark overridden, exactly as the frame paints it.
 *
 * PREVIEW IS UI-ONLY. Hover/focus → `ui/setPreviewTokens`, leave/blur/Escape →
 * `null`. Only the APPLY button writes the document, and it dispatches every
 * affected group with ONE gesture id so the whole preset (or reset) is a single
 * undo step (see `gestureOf` in `store/reducer.ts`).
 *
 * COLOURS ARE WARNINGS, NOT REFUSALS. A low ratio is reported with its measured
 * number; nothing blocks, because a client may legitimately accept low contrast
 * for decorative surfaces. The preset palettes still ship AA-passed
 * (`templates/themePresets.test.ts`).
 */

const TOKEN_GROUPS: ReadonlyArray<keyof DesignTokens> = [
  'color',
  'typography',
  'shape',
  'nav',
  'shell',
  'motion',
  'controls',
];

const COLOR_ROLE_ORDER: readonly ColorRole[] = [
  'primary',
  'secondary',
  'accent',
  'background',
  'text',
  'muted',
  'cardBackground',
  'cardBorder',
];

const RADIUS_OPTIONS: readonly DesignTokens['shape']['borderRadius'][] = [
  'none',
  'small',
  'medium',
  'large',
  'xl',
  'full',
];

type ThemeBlock =
  | 'mode'
  | 'roles'
  | 'contrast'
  | 'font'
  | 'radius'
  | 'compact'
  | 'breadcrumbs'
  | 'motion'
  | 'looks'
  | 'reset';

/**
 * Which blocks each part renders. `all` is the stand-alone panel. The Look panel
 * draws its own theme gallery, colour swatches and corner / density / light-dark
 * segmented controls, so it embeds only the blocks it does not redraw: `colors`
 * (every role + contrast) and `extras` (font, breadcrumbs, effects, reset).
 * `style` is the older grouping, kept for any caller that still wants it.
 */
const PART_BLOCKS: Readonly<Record<'colors' | 'style' | 'extras', readonly ThemeBlock[]>> = {
  colors: ['roles', 'contrast'],
  style: ['mode', 'font', 'radius', 'compact', 'breadcrumbs', 'motion', 'reset'],
  extras: ['font', 'breadcrumbs', 'motion', 'reset'],
};

export interface ThemePanelProps {
  readonly part?: 'all' | 'colors' | 'style' | 'extras';
}

export function ThemePanel({ part = 'all' }: ThemePanelProps = {}) {
  const has = (block: ThemeBlock) => part === 'all' || PART_BLOCKS[part].includes(block);
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const designTokens = useDesignTokens();
  const effectiveTokens = useEffectiveTokens();
  const palette = usePreviewMode();
  const mintGestureId = useGestureIds();

  const [pending, setPending] = useState<ThemePreset | 'reset' | null>(null);

  const switchMode = (mode: 'light' | 'dark') => {
    if (mode === palette) return;
    dispatch({ type: 'ui/setPreviewMode', mode });
  };

  const previewPalette = (tokens: DesignTokens) => () => {
    dispatch({ type: 'ui/setPreviewTokens', tokens });
  };
  const clearPreview = () => dispatch({ type: 'ui/setPreviewTokens', tokens: null });

  const apply = (preset: ThemePreset) => {
    const merged = assertPresetValid(applyPreset(designTokens, preset));
    assertPresetContrast(merged);
    const gestureId = mintGestureId();
    for (const group of presetTargetGroups(preset)) {
      dispatch({ type: 'tokens/set', group, values: merged[group], gestureId });
    }
    dispatch({ type: 'ui/setPreviewTokens', tokens: null });
    setPending(null);
  };

  const resetTheme = () => {
    const gestureId = mintGestureId();
    for (const group of TOKEN_GROUPS) {
      dispatch({ type: 'tokens/set', group, values: DEFAULT_TOKENS[group], gestureId });
    }
    dispatch({ type: 'ui/setPreviewTokens', tokens: null });
    setPending(null);
  };

  const contrastSource = palette === 'dark' ? withDarkPalette(effectiveTokens) : effectiveTokens;
  const contrastPairs = themeContrastChecks(contrastSource);

  const patch = (target: Parameters<typeof dispatch>[0]) => dispatch(target);

  return (
    <section
      className={part === 'all' ? 'flex h-full flex-col gap-4 overflow-y-auto p-3' : 'flex flex-col gap-4'}
      data-testid={part === 'all' ? 'panel-theme' : `panel-theme-${part}`}
    >
      {part === 'all' ? (
        <header className="space-y-1">
          <h2 className="text-sm font-medium">{t('panels.themeTitle')}</h2>
          <p className="text-xs text-muted-foreground">{t('panels.themeHint')}</p>
        </header>
      ) : null}

      {/* Preview palette: light/dark. Canvas frame only, never a global class. */}
      {has('mode') ? (
        <div className="space-y-1.5">
          <p className="text-xs">{t('theme.previewLabel')}</p>
          <div
            className="grid grid-cols-2 gap-1 rounded-md border bg-card p-1"
            role="group"
            aria-label={t('theme.previewLabel')}
          >
            {(['light', 'dark'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={palette === mode}
                className={`h-8 rounded px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  palette === mode ? 'bg-accent text-accent-foreground' : 'text-muted-foreground'
                }`}
                onClick={() => switchMode(mode)}
              >
                {t(`theme.modes.${mode}`)}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Palette colour roles. */}
      {has('roles') ? (
        <fieldset className="space-y-1.5">
          <legend className="text-xs">{t('tokens.color')}</legend>
          <div className="grid grid-cols-1 gap-1.5">
            {COLOR_ROLE_ORDER.map((role) => (
              <ColorField
                key={role}
                role={role}
                label={t(`theme.colors.${role}`)}
                group={designTokens.color}
                onChange={(values) => patch({ type: 'tokens/set', group: 'color', values })}
              />
            ))}
          </div>
        </fieldset>
      ) : null}

      {/* Non-blocking AA warnings over the palette the canvas actually paints. */}
      {has('contrast') ? (
        <div className="space-y-1.5">
          <p className="text-xs">{t('theme.contrastTitle')}</p>
          <ul className="space-y-1">
            {contrastPairs.map((pair) => (
              <li
                key={pair.id}
                className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs ${
                  pair.passes ? 'border-border' : 'border-amber-400/40 bg-amber-50'
                }`}
              >
                <span aria-hidden className={pair.passes ? 'text-green-600' : 'text-amber-600'}>
                  {pair.passes ? <Check className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
                </span>
                <span className="min-w-0 flex-1">
                  {pair.passes ? t('theme.contrastPass') : t('theme.contrastFail')}{' '}
                  {t(`theme.pairs.${pair.id}`)}
                </span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {formatRatio(pair.ratio)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Typography & shape. */}
      {(has('font') || has('radius')) ? (
        <div className="grid grid-cols-2 gap-3">
          {has('font') ? (
            <div className="space-y-1.5">
              <Label htmlFor="pb-theme-font" className="text-xs">
                {t('theme.font')}
              </Label>
              <select
                id="pb-theme-font"
                className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                value={designTokens.typography.fontFamily}
                onChange={(event) =>
                  patch({
                    type: 'tokens/set',
                    group: 'typography',
                    values: { ...designTokens.typography, fontFamily: event.target.value },
                  })
                }
              >
                {FONT_OPTIONS.map((font) => (
                  <option key={font.value} value={font.value}>
                    {t(`theme.fontNames.${font.labelKey}`)}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {has('radius') ? (
            <div className="space-y-1.5">
              <Label htmlFor="pb-theme-radius" className="text-xs">
                {t('theme.radius')}
              </Label>
              <select
                id="pb-theme-radius"
                className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                value={designTokens.shape.borderRadius}
                onChange={(event) =>
                  patch({
                    type: 'tokens/set',
                    group: 'shape',
                    values: { borderRadius: event.target.value as DesignTokens['shape']['borderRadius'] },
                  })
                }
              >
                {RADIUS_OPTIONS.map((value) => (
                  <option key={value} value={value}>
                    {t(`theme.radiusOptions.${value}`)}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Shell: density switches. */}
      {(has('compact') || has('breadcrumbs')) ? (
        <div className="space-y-1.5">
          <p className="text-xs">{t('tokens.shell')}</p>
          <div className="grid grid-cols-2 gap-1.5">
            {has('compact') ? (
              <ToggleField
                id="pb-theme-compact"
                label={t('theme.compactMode')}
                checked={designTokens.shell.compactMode}
                onToggle={(next) =>
                  patch({
                    type: 'tokens/set',
                    group: 'shell',
                    values: { ...designTokens.shell, compactMode: next },
                  })
                }
              />
            ) : null}
            {has('breadcrumbs') ? (
              <ToggleField
                id="pb-theme-breadcrumbs"
                label={t('theme.breadcrumbs')}
                checked={designTokens.shell.showBreadcrumbs}
                onToggle={(next) =>
                  patch({
                    type: 'tokens/set',
                    group: 'shell',
                    values: { ...designTokens.shell, showBreadcrumbs: next },
                  })
                }
              />
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Motion. */}
      {has('motion') ? (
        <div className="space-y-1.5">
          <p className="text-xs">{t('tokens.motion')}</p>
          <div className="grid grid-cols-2 gap-1.5">
            <ToggleField
              id="pb-theme-shadows"
              label={t('theme.shadows')}
              checked={designTokens.motion.shadows}
              onToggle={(next) =>
                patch({
                  type: 'tokens/set',
                  group: 'motion',
                  values: { ...designTokens.motion, shadows: next },
                })
              }
            />
            <ToggleField
              id="pb-theme-animations"
              label={t('theme.animations')}
              checked={designTokens.motion.animations}
              onToggle={(next) =>
                patch({
                  type: 'tokens/set',
                  group: 'motion',
                  values: { ...designTokens.motion, animations: next },
                })
              }
            />
          </div>
        </div>
      ) : null}

      {/* Preset looks: hover/focus previews, apply needs a confirm. */}
      {has('looks') ? (
        <div className="space-y-1.5">
          <p className="text-xs">{t('theme.presetsLabel')}</p>
          <p className="text-xs text-muted-foreground">{t('theme.presetsHint')}</p>
          <ul className="flex flex-col gap-2">
            {THEME_PRESETS.map((preset) => (
              <li key={preset.id}>
                <button
                  type="button"
                  className="flex w-full items-start gap-2 rounded-md border bg-card p-2 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-keyshortcuts="Escape"
                  onMouseEnter={previewPalette(applyPreset(designTokens, preset))}
                  onMouseLeave={clearPreview}
                  onFocus={previewPalette(applyPreset(designTokens, preset))}
                  onBlur={clearPreview}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.currentTarget.blur();
                      clearPreview();
                    }
                  }}
                  onClick={() => setPending(preset)}
                >
                  <Sparkles aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">
                      {t(`theme.presets.${preset.labelKey}`)}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {t(`theme.presets.${preset.descriptionKey}`)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {has('reset') ? (
        <div className="space-y-1.5 border-t pt-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => setPending('reset')}
          >
            <RotateCcw aria-hidden className="size-3.5" />
            {t('theme.reset')}
          </Button>
        </div>
      ) : null}

      {pending === 'reset' ? (
        <ConfirmDialog
          open
          title={t('theme.resetConfirmTitle')}
          description={t('theme.resetConfirmBody')}
          confirmLabel={t('theme.reset')}
          cancelLabel={t('shell.cancel')}
          onConfirm={resetTheme}
          onCancel={() => setPending(null)}
        />
      ) : pending ? (
        <ConfirmDialog
          open
          title={t('theme.presetConfirmTitle', {
            name: t(`theme.presets.${pending.labelKey}`),
          })}
          description={t('theme.presetConfirmBody')}
          confirmLabel={t('theme.applyPreset')}
          cancelLabel={t('shell.cancel')}
          onConfirm={() => apply(pending)}
          onCancel={() => setPending(null)}
        />
      ) : null}
    </section>
  );
}

interface ColorFieldProps {
  readonly role: ColorRole;
  readonly label: string;
  readonly group: DesignTokens['color'];
  readonly onChange: (next: DesignTokens['color']) => void;
}

/**
 * One colour role editor: native swatch + strict-hex field + reset-to-default.
 *
 * `PageSettings`-style debounce: a drag on the swatch emits ONE dispatch after
 * 300ms of quiet (pointer-up flushes it), so a drag is one undo entry; the hex
 * field commits on blur/Enter and reverts to the committed value when invalid —
 * a bad value is never stored and never shown in the document.
 */
function ColorField({ role, label, group, onChange }: ColorFieldProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const [draft, setDraft] = useState(group[role]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestGroup = useRef(group);

  useEffect(() => {
    latestGroup.current = group;
    setDraft(group[role]);
  }, [group, role]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    };
  }, []);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const schedule = (next: string) => {
    setDraft(next);
    clearTimer();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      onChange({ ...latestGroup.current, [role]: next.toUpperCase() });
    }, 300);
  };

  const flush = () => {
    if (timerRef.current === null) return;
    clearTimer();
    if (/^#[0-9a-fA-F]{6}$/.test(draft)) {
      onChange({ ...latestGroup.current, [role]: draft.toUpperCase() });
    }
  };

  const commit = () => {
    clearTimer();
    if (/^#[0-9a-fA-F]{6}$/.test(draft)) {
      onChange({ ...latestGroup.current, [role]: draft.toUpperCase() });
    } else {
      setDraft(group[role]);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <label className="flex min-w-0 flex-1 items-center gap-2 text-xs" htmlFor={`pb-color-${role}`}>
        <input
          id={`pb-color-${role}`}
          type="color"
          aria-label={label}
          className="h-7 w-10 shrink-0 cursor-pointer rounded border bg-transparent"
          value={group[role]}
          onChange={(event) => schedule(event.target.value)}
          onPointerUp={flush}
        />
        <span className="min-w-0 flex-1 truncate">{label}</span>
      </label>
      <Input
        aria-label={t('theme.hexField', { role: label })}
        className="h-7 w-[5.5rem] font-mono text-xs"
        value={draft}
        pattern="^#[0-9a-fA-F]{6}$"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
          }
        }}
      />
      <button
        type="button"
        aria-label={t('theme.resetRole', { role: label })}
        className="grid h-7 w-7 shrink-0 place-items-center rounded border text-muted-foreground hover:bg-accent"
        onClick={() => onChange({ ...group, [role]: DEFAULT_TOKENS.color[role] })}
      >
        <RotateCcw aria-hidden className="size-3.5" />
      </button>
    </div>
  );
}

interface ToggleFieldProps {
  readonly id: string;
  readonly label: string;
  readonly checked: boolean;
  readonly onToggle: (next: boolean) => void;
}

function ToggleField({ id, label, checked, onToggle }: ToggleFieldProps) {
  return (
    <label
      htmlFor={id}
      className="flex items-center gap-2 rounded-md border bg-card px-2 py-1.5 text-xs"
    >
      <input
        id={id}
        type="checkbox"
        className="h-4 w-4 accent-primary"
        checked={checked}
        onChange={(event) => onToggle(event.target.checked)}
      />
      <span className="truncate">{label}</span>
    </label>
  );
}
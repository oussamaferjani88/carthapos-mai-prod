import type { DesignTokens } from '../../contract/designTokens';
import type { BuilderAction } from '../../store/actions';
import {
  applyPreset,
  assertPresetContrast,
  assertPresetValid,
  presetTargetGroups,
  type ThemePreset,
} from '../../templates/themePresets';

/**
 * Applying a theme, as actions: one `tokens/set` per group the preset names, all
 * under ONE gesture id (so the whole look is a single undo step), then the hover
 * preview cleared. Shared by the theme gallery and the command palette; the
 * Theme panel's own apply builds the same list.
 */
export function themeApplyActions(
  tokens: DesignTokens,
  preset: ThemePreset,
  gestureId: string,
): BuilderAction[] {
  const merged = assertPresetValid(applyPreset(tokens, preset));
  assertPresetContrast(merged);
  return [
    ...presetTargetGroups(preset).map(
      (group): BuilderAction => ({ type: 'tokens/set', group, values: merged[group], gestureId }),
    ),
    { type: 'ui/setPreviewTokens', tokens: null },
  ];
}

/**
 * True when applying `preset` would change nothing: every group it names already
 * holds exactly its values. That is what "this theme is applied" means to the
 * person looking at the gallery, even after they tweak an unrelated token.
 */
export function isPresetApplied(tokens: DesignTokens, preset: ThemePreset): boolean {
  const merged = applyPreset(tokens, preset);
  return presetTargetGroups(preset).every(
    (group) => JSON.stringify(merged[group]) === JSON.stringify(tokens[group]),
  );
}

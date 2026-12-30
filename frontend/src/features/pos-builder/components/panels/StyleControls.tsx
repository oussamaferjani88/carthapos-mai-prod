import { useTranslation } from 'react-i18next';

import type { DesignTokens } from '../../contract/designTokens';
import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderDispatch, useBuilderState } from '../../store/builderContext';
import { useDesignTokens } from '../../store/selectors';
import { currentDocument } from '../../store/reducer';
import { isAcross, nextShell, shellOf, sideOf, SIDEBAR_SIDES, HEADER_TONES, SIDEBAR_TONES, SIDEBAR_VARIANTS } from '../../contract/shell';

type Radius = DesignTokens['shape']['borderRadius'];

/**
 * Three corner choices over the existing six-step radius token. Each choice
 * WRITES one exact value; the active choice is read back by range, so a theme
 * that set `large` still lights up "Rounded".
 */
const CORNERS: readonly { readonly id: 'square' | 'rounded' | 'veryRounded'; readonly value: Radius; readonly matches: readonly Radius[] }[] = [
  { id: 'square', value: 'none', matches: ['none', 'small'] },
  { id: 'rounded', value: 'medium', matches: ['medium', 'large'] },
  { id: 'veryRounded', value: 'xl', matches: ['xl', 'full'] },
];

const CORNER_KEYS = {
  square: 'appearance.cornersSquare',
  rounded: 'appearance.cornersRounded',
  veryRounded: 'appearance.cornersVeryRounded',
} as const;

/**
 * Corners, density, navigation, sidebar side, sidebar tone and light / dark as segmented controls.
 *
 * Navigation and tone are the document's `shell` (one `shell/set`, one undo entry
 * each); applying a design sets both, a colour theme never touches either.
 *
 * Corners and density are real tokens (`shape.borderRadius`, `shell.compactMode`),
 * so each click is a normal undoable `tokens/set`. Light / dark is NOT a token:
 * the POS has one palette and dark is a canvas preview (`ui/setPreviewMode`,
 * never saved). No token was added for it.
 */
export interface StyleControlsProps {
  /**
   * `look`: corners and density (the Marque section; light / dark / auto is in « Modèle et thème »).
   * `navigation`: the POS menu bar: style, side, tone (the Pages section).
   * `all`: both, for any caller that still wants one block.
   */
  readonly part?: 'all' | 'look' | 'navigation';
}

export function StyleControls({ part = 'all' }: StyleControlsProps = {}) {
  const look = part !== 'navigation';
  const nav = part !== 'look';
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const tokens = useDesignTokens();
  const shell = shellOf(currentDocument(useBuilderState()));
  const sidebar = shell.sidebar;
  const tone = shell.tone ?? 'brand';
  const header = shell.header ?? 'light';
  const side = sideOf(shell);

  return (
    <div className="space-y-3" data-testid={part === 'all' ? 'style-controls' : `style-controls-${part}`}>
      {look ? (<>
      <Segmented
        label={t('appearance.corners')}
        testId="style-corners"
        options={CORNERS.map((corner) => ({
          id: corner.id,
          label: t(CORNER_KEYS[corner.id]),
          active: corner.matches.includes(tokens.shape.borderRadius),
          onSelect: () => {
            if (tokens.shape.borderRadius === corner.value) return;
            dispatch({ type: 'tokens/set', group: 'shape', values: { ...tokens.shape, borderRadius: corner.value } });
          },
        }))}
      />
      <Segmented
        label={t('appearance.density')}
        testId="style-density"
        options={[
          { id: 'compact', label: t('appearance.densityCompact'), value: true },
          { id: 'comfortable', label: t('appearance.densityComfortable'), value: false },
        ].map((option) => ({
          id: option.id,
          label: option.label,
          active: tokens.shell.compactMode === option.value,
          onSelect: () => {
            if (tokens.shell.compactMode === option.value) return;
            dispatch({ type: 'tokens/set', group: 'shell', values: { ...tokens.shell, compactMode: option.value } });
          },
        }))}
      />
      </>) : null}
      {nav ? (<>
      <Segmented
        label={t('appearance.navigation')}
        testId="style-navigation"
        options={SIDEBAR_VARIANTS.map((value) => ({
          id: value,
          label: t(`appearance.nav.${value}`),
          active: sidebar === value,
          // One `shell/set` per change, so one undo entry; the grid area and Fit
          // follow the shell (`frameSize.gridAreaSize`).
          // The tone is kept: changing the navigation never resets it.
          onSelect: () => {
            if (sidebar !== value) dispatch({ type: 'shell/set', shell: nextShell(shell, { sidebar: value }) });
          },
        }))}
      />
      {isAcross(sidebar) ? null : (
        <Segmented
          label={t('appearance.side')}
          testId="style-side"
          options={SIDEBAR_SIDES.map((value) => ({
            id: value,
            label: t(`appearance.sides.${value}`),
            active: side === value,
            // One `shell/set` per change, so one undo entry. Hidden for the top
            // navigation, which has no side; the choice is kept for when it comes back.
            onSelect: () => {
              if (side !== value) dispatch({ type: 'shell/set', shell: nextShell(shell, { side: value }) });
            },
          }))}
        />
      )}
      <Segmented
        label={t('appearance.tone')}
        hint={t('appearance.toneHint')}
        testId="style-tone"
        options={SIDEBAR_TONES.map((value) => ({
          id: value,
          label: t(`appearance.tones.${value}`),
          active: tone === value,
          // One `shell/set` per change, so one undo entry.
          onSelect: () => {
            if (tone !== value) dispatch({ type: 'shell/set', shell: nextShell(shell, { tone: value }) });
          },
        }))}
      />
      <Segmented
        label={t('appearance.header')}
        testId="style-header"
        options={HEADER_TONES.map((value) => ({
          id: value,
          label: t(`appearance.tones.${value}`),
          active: header === value,
          // One `shell/set` per change, so one undo entry.
          onSelect: () => {
            if (header !== value) dispatch({ type: 'shell/set', shell: nextShell(shell, { header: value }) });
          },
        }))}
      />
      </>) : null}
    </div>
  );
}

interface SegmentedOption {
  readonly id: string;
  readonly label: string;
  readonly active: boolean;
  readonly onSelect: () => void;
}

function Segmented({
  label,
  hint,
  testId,
  options,
}: {
  readonly label: string;
  readonly hint?: string;
  readonly testId: string;
  readonly options: readonly SegmentedOption[];
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-[12px] font-medium" title={hint}>{label}</p>
      <div className="pbe-segmented" role="group" aria-label={label} title={hint} data-testid={testId}>
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={option.active}
            data-testid={`${testId}-${option.id}`}
            onClick={option.onSelect}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

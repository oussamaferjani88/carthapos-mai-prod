import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

import type { DesignTokens } from '../../contract/designTokens';
import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderDispatch } from '../../store/builderContext';
import { useDesignTokens } from '../../store/selectors';
import { EDITOR_ROOT_CLASS } from '../shell/editorStyles';

/** The three roles a shop owner thinks of as "my colours". */
const ROLES = ['primary', 'secondary', 'accent'] as const;
type SwatchRole = (typeof ROLES)[number];

/** Twelve suggestions, all dark enough for white text on them to stay readable. */
export const SWATCH_PRESETS = [
  '#0A0A0A',
  '#1D4ED8',
  '#0369A1',
  '#0F766E',
  '#166534',
  '#4D7C0F',
  '#B45309',
  '#C2410C',
  '#B91C1C',
  '#BE123C',
  '#7E22CE',
  '#4338CA',
] as const;

const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * Primary / secondary / accent as three swatches. Clicking one opens a popover
 * with a hex field and twelve suggestions.
 *
 * WHILE OPEN, every change previews live on the canvas through the UI-only
 * `ui/setPreviewTokens` (not undoable, not dirty). ON CLOSE the final colour is
 * written with ONE `tokens/set`, so a session of trying colours is ONE undo entry.
 * Escape closes WITHOUT applying — the conventional "cancel" — and clears the
 * preview.
 */
export function ColorSwatches() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const tokens = useDesignTokens();

  return (
    <div className="grid grid-cols-3 gap-2" data-testid="color-swatches">
      {ROLES.map((role) => (
        <Swatch key={role} role={role} label={t(`theme.colors.${role}`)} tokens={tokens} />
      ))}
    </div>
  );
}

function Swatch({
  role,
  label,
  tokens,
}: {
  readonly role: SwatchRole;
  readonly label: string;
  readonly tokens: DesignTokens;
}) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(tokens.color[role]);
  const cancelled = useRef(false);

  const preview = (hex: string) => {
    setDraft(hex);
    if (!HEX.test(hex)) return;
    dispatch({
      type: 'ui/setPreviewTokens',
      tokens: { ...tokens, color: { ...tokens.color, [role]: hex.toUpperCase() } },
    });
  };

  const onOpenChange = (next: boolean) => {
    if (next) {
      cancelled.current = false;
      setDraft(tokens.color[role]);
      setOpen(true);
      return;
    }
    setOpen(false);
    dispatch({ type: 'ui/setPreviewTokens', tokens: null });
    if (cancelled.current) return;
    const value = draft.toUpperCase();
    if (HEX.test(value) && value !== tokens.color[role].toUpperCase()) {
      dispatch({ type: 'tokens/set', group: 'color', values: { ...tokens.color, [role]: value } });
    }
  };

  const shown = open && HEX.test(draft) ? draft : tokens.color[role];

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="pbe-swatch"
          aria-label={`${label} ${tokens.color[role]}`}
          data-testid={`swatch-${role}`}
        >
          <span className="pbe-swatch-chip" style={{ background: shown }} aria-hidden />
          <span className="pbe-swatch-label">{label}</span>
          <span className="pbe-swatch-hex">{shown.toUpperCase()}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        // Rendered in a portal: it carries the editor root class itself.
        className={`${EDITOR_ROOT_CLASS} w-[232px] rounded-xl p-3 shadow-[0_8px_24px_rgba(0,0,0,0.12)]`}
        data-testid={`swatch-popover-${role}`}
        onEscapeKeyDown={() => {
          cancelled.current = true;
        }}
      >
        <label className="mb-2 block text-[12px] font-medium" htmlFor={`pb-swatch-hex-${role}`}>
          {t('appearance.hexLabel')}
        </label>
        <input
          id={`pb-swatch-hex-${role}`}
          className="mb-3 h-8 w-full rounded-lg border border-[#E3E1DC] px-2 font-mono text-[13px]"
          value={draft}
          maxLength={7}
          data-testid={`swatch-hex-${role}`}
          onChange={(event) => preview(event.target.value.trim())}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              onOpenChange(false);
            }
          }}
        />
        <p className="mb-2 text-[12px] text-[#5A6267]">{t('appearance.swatchPresets')}</p>
        <div className="grid grid-cols-6 gap-1.5" role="group" aria-label={t('appearance.swatchPresets')}>
          {SWATCH_PRESETS.map((hex) => (
            <button
              key={hex}
              type="button"
              className="pbe-preset-dot"
              style={{ background: hex }}
              aria-label={hex}
              aria-pressed={draft.toUpperCase() === hex}
              data-testid={`swatch-preset-${role}-${hex.slice(1)}`}
              onClick={() => preview(hex)}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

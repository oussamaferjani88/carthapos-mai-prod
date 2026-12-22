import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pipette } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderDispatch } from '../../store/builderContext';
import { useDesignTokens } from '../../store/selectors';
import { isImageDataUri } from '../../utils/brandUpload';
import { dominantColor, sampleLogoPixels } from '../../utils/logoColor';

type Outcome = { readonly kind: 'found'; readonly hex: string } | { readonly kind: 'none' } | null;

export interface LogoColorButtonProps {
  /** Injectable for tests: jsdom has no canvas, so the sampler is swapped out there. */
  readonly sample?: (dataUri: string) => Promise<ArrayLike<number> | null>;
}

/**
 * "Use my logo's colour": samples the uploaded logo, finds its dominant colour and
 * makes it the primary colour in ONE `tokens/set` (so ONE undo entry). The colour
 * found is shown as a small swatch; a logo with no clear colour gets a friendly
 * message instead of a guess.
 */
export function LogoColorButton({ sample = sampleLogoPixels }: LogoColorButtonProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const tokens = useDesignTokens();
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [busy, setBusy] = useState(false);

  const logo = tokens.business.logo;
  const hasLogo = isImageDataUri(logo);

  const run = async () => {
    if (!hasLogo) return;
    setBusy(true);
    try {
      const data = await sample(logo);
      const hex = data ? dominantColor(data) : null;
      if (hex === null) {
        setOutcome({ kind: 'none' });
        return;
      }
      setOutcome({ kind: 'found', hex });
      if (hex !== tokens.color.primary.toUpperCase()) {
        dispatch({ type: 'tokens/set', group: 'color', values: { ...tokens.color, primary: hex } });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2" data-testid="logo-color">
      <button
        type="button"
        className="pbe-btn pbe-btn-secondary w-full"
        disabled={!hasLogo || busy}
        title={hasLogo ? t('appearance.logoColor') : t('appearance.logoColorNeedsLogo')}
        data-testid="logo-color-button"
        onClick={() => void run()}
      >
        <Pipette aria-hidden />
        <span>{t('appearance.logoColor')}</span>
      </button>
      <p role="status" aria-live="polite" className="flex items-center gap-2 text-[12px] text-[#5A6267]">
        {!hasLogo ? (
          t('appearance.logoColorNeedsLogo')
        ) : outcome?.kind === 'found' ? (
          <>
            <span
              className="inline-block h-4 w-4 shrink-0 rounded border border-[#E3E1DC]"
              style={{ background: outcome.hex }}
              data-testid="logo-color-swatch"
            />
            {t('appearance.logoColorFound', { hex: outcome.hex })}
          </>
        ) : outcome?.kind === 'none' ? (
          t('appearance.logoColorNone')
        ) : null}
      </p>
    </div>
  );
}

import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { BrandPanel } from './BrandPanel';
import { Fold, FoldGroup } from './Fold';
import { useFolds } from './useFolds';
import { LogoColorButton } from './LogoColorButton';
import { StyleControls } from './StyleControls';
import { ThemePanel } from './ThemePanel';

export type AppearanceSection = 'themes' | 'brand';

export interface AppearancePanelProps {
  /**
   * A section to bring into view (the welcome card's "choose a theme" / "add my
   * logo"). `nonce` changes on every request so asking twice still scrolls.
   */
  readonly focus?: { readonly section: AppearanceSection; readonly nonce: number } | null;
}

/**
 * "Identité": how the POS looks as YOUR shop: a theme, the name and logo, the
 * colours, then corners / density / light-dark. The shop's contact, currency and
 * tax settings are not design: they live in the right panel's "Boutique" tab.
 * The menu bar's style and the page settings live in "Pages".
 *
 * The panel owns no document state. Each card dispatches the same token actions
 * the older forms did, so every field keeps its validation, debounce and undo.
 */
export function AppearancePanel({ focus = null }: AppearancePanelProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const brandRef = useRef<HTMLElement | null>(null);

  const folds = useFolds('brand');
  const { setOpenId } = folds;

  useEffect(() => {
    if (!focus) return;
    // Themes moved to « Modèle et thème » (PosBuilder opens that panel for them).
    const target = focus.section === 'brand' ? brandRef.current : null;
    if (!target) return;
    setOpenId('brand');
    if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'start' });
    target.focus({ preventScroll: true });
  }, [focus, setOpenId]);

  return (
    <div className="pbe-panel-scroll" data-testid="panel-appearance">
      <h1 className="pbe-panel-title px-3 pt-2">{t('rail.appearance')}</h1>
      <FoldGroup state={folds}>
      <Fold id="brand" title={t('appearance.brand')} testId="appearance-brand" sectionRef={brandRef}>
        <BrandPanel part="identity" />
        <LogoColorButton />
      </Fold>

      <Fold id="style" title={t('appearance.style')} testId="appearance-style">
        <StyleControls part="look" />
        <details className="pbe-disclosure" data-testid="appearance-more-style">
          <summary className="py-1 text-[12px] font-medium">{t('appearance.moreStyle')}</summary>
          <div className="pt-3">
            <ThemePanel part="extras" />
          </div>
        </details>
      </Fold>
      </FoldGroup>
    </div>
  );
}

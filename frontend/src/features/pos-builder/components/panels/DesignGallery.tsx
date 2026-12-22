import { useContext, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Minus, Plus } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { resolveSectorTemplateId } from '../../contract/legacyHydration';
import { useBuilderDispatch, useBuilderState } from '../../store/builderContext';
import { currentDocument } from '../../store/reducer';
import { applyDesign, designStatus, hasOwnColors } from '../../designs/applyDesign';
import type { Design } from '../../designs/designTypes';
import { useDesignPreview } from '../../designs/designPreview';
import { byTrade, isAdvised } from '../../designs/advisedDesigns';
import { DESIGNS } from '../../designs/registry';
import { TradeContext } from '../../widgets/tradeSamples';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { DesignMiniature } from './DesignMiniature';

/**
 * "Designs": whole-POS designs (shell, widget variants, page layouts, a starting
 * look), at the top of the Templates panel. The models advised for the shop's trade are
 * shown (and the one in use); « Voir tous les modèles » lists the others.
 *
 * HOVER / FOCUS previews the whole design over the canvas (UI-only, see
 * `DesignPreviewOverlay`); leaving, blurring or Escape clears it. CLICK / Enter
 * asks for confirmation, then replaces pages, shell and look as ONE undo entry
 * (`document/replace`), keeping the business identity, currency, modules and any
 * page the design does not define. The applied design shows a check until its
 * structure diverges, then "Customised".
 */
export function DesignGallery() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const document = currentDocument(useBuilderState());
  const { setPreviewId } = useDesignPreview();
  const [pending, setPending] = useState<Design | null>(null);
  const trade = useContext(TradeContext);
  const sector = trade ?? resolveSectorTemplateId(document.tokens.locale.sector);
  const designs = byTrade(DESIGNS, sector);
  const [showAll, setShowAll] = useState(false);
  const isShort = designs.some((design) => isAdvised(design, sector));
  const isListed = (design: Design) =>
    !isShort || showAll || isAdvised(design, sector) || designStatus(document, design) !== 'none';
  const cards = useRef<(HTMLButtonElement | null)[]>([]);

  const apply = (design: Design, keepColors = false) => {
    setPreviewId(null);
    dispatch({ type: 'document/replace', document: applyDesign(document, design, { keepColors }) });
    setPending(null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === 'Escape') {
      setPreviewId(null);
      return;
    }
    const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    let next = index + step;
    while (designs[next] && !isListed(designs[next]!)) next += step;
    cards.current[next]?.focus();
  };

  return (
    <section aria-label={t('designs.title')} data-testid="design-gallery">
      <div className="pbe-design-grid" role="list" onMouseLeave={() => setPreviewId(null)}>
        {designs.map((design, index) => {
          const status = designStatus(document, design);
          const name = t(design.nameKey);
          return (
            <div role="listitem" key={design.id} hidden={!isListed(design)}>
              <button
                ref={(node) => {
                  cards.current[index] = node;
                }}
                type="button"
                className="pbe-design-card"
                data-testid={`design-card-${design.id}`}
                data-status={status}
                aria-label={
                  status === 'applied'
                    ? `${name} — ${t('designs.applied')}`
                    : status === 'customised'
                      ? `${name} — ${t('designs.customised')}`
                      : name
                }
                title={t(design.descriptionKey)}
                onMouseEnter={() => setPreviewId(design.id)}
                onMouseLeave={() => setPreviewId(null)}
                onFocus={() => setPreviewId(design.id)}
                onBlur={() => setPreviewId(null)}
                onKeyDown={(event) => onKeyDown(event, index)}
                onClick={() => setPending(design)}
              >
                <DesignMiniature design={design} />
                {isAdvised(design, sector) ? (
                  <span className="pbe-design-advised" data-testid={`design-advised-${design.id}`}>{t('designs.advised')}</span>
                ) : null}
                <span className="pbe-design-text">
                  <span className="pbe-design-name">
                    {name}
                    {status === 'applied' ? (
                      <span className="pbe-design-badge" data-testid={`design-check-${design.id}`}>
                        <Check aria-hidden />
                      </span>
                    ) : status === 'customised' ? (
                      <span className="pbe-design-chip" title={t('designs.customised')} data-testid={`design-customised-${design.id}`}>
                        {t('designs.customised')}
                      </span>
                    ) : null}
                  </span>
                  {/* Two compact columns: the one-liner is the tooltip and the spoken text. */}
                  <span className="sr-only">{t(design.descriptionKey)}</span>
                </span>
              </button>
            </div>
          );
        })}
      </div>
      {isShort ? (
        <button
          type="button"
          className="pbe-more-models"
          aria-expanded={showAll}
          data-testid="design-show-all"
          onClick={() => setShowAll((value) => !value)}
        >
          {showAll ? <Minus aria-hidden /> : <Plus aria-hidden />}
          {showAll ? t('designs.showLess') : t('designs.showAll', { total: designs.length })}
        </button>
      ) : null}
      {pending ? (
        <ConfirmDialog
          open
          title={t('designs.confirmTitle', { name: t(pending.nameKey) })}
          description={t('designs.confirmBody')}
          confirmLabel={t('designs.confirmApply')}
          cancelLabel={t('shell.cancel')}
          onConfirm={() => apply(pending)}
          secondary={
            hasOwnColors(document, DESIGNS) ? { label: t('designs.keepColors'), onConfirm: () => apply(pending, true) } : undefined
          }
          onCancel={() => setPending(null)}
        />
      ) : null}
    </section>
  );
}

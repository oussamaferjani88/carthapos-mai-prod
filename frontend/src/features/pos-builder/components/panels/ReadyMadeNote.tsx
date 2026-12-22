import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderDispatch, useBuilderState } from '../../store/builderContext';
import { currentDocument } from '../../store/reducer';
import { DASHBOARD_PAGE_ID, SALES_PAGE_ID, STOCK_PAGE_ID } from '../../templates/posPages';
import { pageDisplayName } from './pageDisplayName';

/** Beside a page whose layout is the till's own: what it takes from the design, and where to go. */
export function ReadyMadeNote() {
  const { t, i18n } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const pages = currentDocument(useBuilderState()).pages;
  return (
    <div className="pbe-simple" data-testid="ready-made-note">
      <p className="text-[14px] leading-snug">{t('pagesSection.readyMade')}</p>
      <p className="text-[13px] leading-snug text-[#5A6267]">{t('pagesSection.readyMadeGo')}</p>
      {[SALES_PAGE_ID, DASHBOARD_PAGE_ID, STOCK_PAGE_ID].map((id) => {
        const page = pages.find((entry) => entry.pageId === id);
        return page ? (
          <button key={id} type="button" className="pbe-row" onClick={() => dispatch({ type: 'ui/setCurrentPage', pageId: id })}>
            {pageDisplayName(page, t, i18n.language)}
          </button>
        ) : null;
      })}
    </div>
  );
}

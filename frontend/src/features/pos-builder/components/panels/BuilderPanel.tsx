import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useActivePage } from '../../store/selectors';
import { SALES_PAGE_ID } from '../../templates/posPages';
import { PageSettings } from '../inspector/PageSettings';
import type { RailItemId } from '../rail/BuilderRail';
import { AppearancePanel, type AppearancePanelProps } from './AppearancePanel';
import { Fold, FoldGroup } from './Fold';
import { useFolds } from './useFolds';
import { PageSectionPanel } from './PageSectionPanel';
import { isReadyMadePage } from './pageKinds';
import { PagesPanel } from './PagesPanel';
import { ReadyMadeNote } from './ReadyMadeNote';
import { StyleControls } from './StyleControls';
import { ModelThemePanel } from './ModelThemePanel';
import { WidgetsPanel } from './WidgetsPanel';

export interface BuilderPanelProps {
  readonly item: RailItemId;
  /** Forwarded to the Identity panel (the welcome card's section shortcuts). */
  readonly appearanceFocus?: AppearancePanelProps['focus'];
  /** A section asked to edit one block: the shell shows the right panel's Bloc tab. */
  readonly onEditBlock?: () => void;
}

export function BuilderPanel({ item, appearanceFocus = null, onEditBlock }: BuilderPanelProps) {
  switch (item) {
    // « Modèle et thème »: the model (style), the theme (colours, light / dark / auto),
    // each colour, and a fresh start from the shop's trade.
    case 'templates':
      return <ModelThemePanel />;

    // « Marque »: name, logo, contact details, and the style details (corners, density).
    case 'appearance':
      return <AppearancePanel focus={appearanceFocus} />;

    // The sale screen's blocks, with their settings.
    case 'sale':
      return <PageSectionPanel pageId={SALES_PAGE_ID} copyKey="sale" onEditBlock={onEditBlock} />;

    // Pages, the POS menu bar, and the active page's own settings.
    case 'pages':
      return <PagesSection />;

    // « Mise en page »: the till's menu, then the block library. Its entries are HTML5 drag sources onto the canvas and,
    // equivalently, buttons that append the widget for keyboard operators.
    case 'widgets':
      return <LayoutSection />;

    default:
      return null;
  }
}

function LayoutSection() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const folds = useFolds('blocks');
  return (
    <div className="pbe-panel-scroll" data-testid="panel-layout-section">
      <h1 className="pbe-panel-title px-3 pt-2">{t('rail.widgets')}</h1>
      <FoldGroup state={folds}>
        <Fold id="menu" title={t('frame.layoutMenu')} testId="pages-menu-bar">
          <StyleControls part="navigation" />
        </Fold>
        <Fold id="blocks" title={t('frame.layoutBlocks')} testId="layout-blocks">
          <WidgetsPanel bare />
        </Fold>
      </FoldGroup>
    </div>
  );
}

function PagesSection() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const page = useActivePage();
  const folds = useFolds('list');
  return (
    <div className="pbe-panel-scroll" data-testid="panel-pages-section">
      <h1 className="pbe-panel-title px-3 pt-2">{t('rail.pages')}</h1>
      <FoldGroup state={folds}>
        <Fold id="list" title={t('frame.pageTabs')} hint={t('pages.hint')} testId="pages-list">
          <PagesPanel bare />
        </Fold>
        {isReadyMadePage(page.pageId) ? (
          <ReadyMadeNote />
        ) : (
          <Fold id="settings" title={t('pageSettings.title')} testId="page-settings">
            <PageSettings page={page} />
          </Fold>
        )}
      </FoldGroup>
    </div>
  );
}

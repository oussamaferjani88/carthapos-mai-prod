import { useTranslation } from 'react-i18next';
import { Download, Upload, X } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { usePersistence } from '../../persistence/persistenceContext';
import { HistoryList } from '../../persistence/HistoryDialog';
import i18next from 'i18next';

import { currentEditorLanguage } from '../../i18n/editorLanguage';
import { useBuilderDispatch } from '../../store/builderContext';
import { useActivePage, useSelectedInstance, useSelectedInstanceIds } from '../../store/selectors';
import { BuilderInspector } from '../inspector/BuilderInspector';
import { blockName } from './blockName';
import { pageDisplayName } from './pageDisplayName';
import { isReadyMadePage } from './pageKinds';
import { ReadyMadeNote } from './ReadyMadeNote';
import type { RightTabId } from '../rail/BuilderRail';
import { BrandPanel } from './BrandPanel';

export interface RightPanelProps {
  readonly tab: RightTabId;
  readonly onClose: () => void;
}

/**
 * The right side of the approved editor: the settings of what was clicked on the till,
 * under its own name. Nothing clicked: the parts of the page, to pick one by its name.
 * The "…" menu also opens the saved versions (with export / import) and the
 * shop's details (currency, VAT, contact) here.
 */
export function RightPanel({ tab, onClose }: RightPanelProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const block = useSelectedInstance();
  // A selection can belong to the page that was open before.
  const selectedIds = useSelectedInstanceIds();
  const page = useActivePage();
  const selectionCount = selectedIds.filter((id) => page.instances.some((entry) => entry.instanceId === id)).length;
  const selectedHere = selectionCount > 0;
  const title =
    tab !== 'block'
      ? t(`rightRail.${tab}`)
      : selectionCount > 1
        ? `${t('inspector.title')} (${selectionCount})`
        : block
          ? blockName(block, t)
          : pageDisplayName(page, t, currentEditorLanguage(i18next.language));
  const persistence = usePersistence();

  return (
    <div className="flex h-full w-full flex-col bg-white" data-testid="right-panel">
      <header className="pbe-right-header">
        <div className="min-w-0">
          <span className="pbe-field-label">{tab === 'block' && block ? t('frame.selection') : t('frame.nothing')}</span>
          <h2 className="pbe-panel-title truncate" data-testid="right-panel-title">{title}</h2>
        </div>
        <button
          type="button"
          className="pbe-btn pbe-btn-ghost pbe-icon-btn ms-auto"
          aria-label={t('rightRail.close')}
          title={t('rightRail.close')}
          data-testid="right-panel-close"
          onClick={onClose}
        >
          <X aria-hidden />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto" data-testid={`right-panel-${tab}`}>
        {tab === 'block' ? (selectedHere ? <BuilderInspector /> : <PickBlock />) : null}
        {tab === 'history' ? (
          <div className="flex flex-col gap-3 p-3">
            <p className="text-[12px] text-[#5A6267]">{t('rightRail.historyIntro')}</p>
            {persistence ? (
              <>
                <HistoryList />
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="pbe-btn pbe-btn-secondary flex-1"
                    data-testid="history-export"
                    onClick={() => persistence.exportDownload()}
                  >
                    <Download aria-hidden />
                    <span>{t('persistence.export')}</span>
                  </button>
                  <button
                    type="button"
                    className="pbe-btn pbe-btn-secondary flex-1"
                    data-testid="history-import"
                    onClick={() => persistence.importStart()}
                  >
                    <Upload aria-hidden />
                    <span>{t('persistence.import')}</span>
                  </button>
                </div>
              </>
            ) : (
              <p className="text-[12px] text-[#5A6267]">{t('rightRail.historyUnavailable')}</p>
            )}
          </div>
        ) : null}
        {tab === 'shop' ? (
          <div className="flex flex-col gap-3 p-3" data-testid="panel-shop">
            <p className="text-[12px] text-[#5A6267]">{t('rightRail.shopIntro')}</p>
            <BrandPanel part="details" />
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Nothing selected: what to do, and the page's parts by name (keyboard and small blocks). */
function PickBlock() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const page = useActivePage();
  if (isReadyMadePage(page.pageId)) return <ReadyMadeNote />;
  return (
    <div className="pbe-simple" data-testid="pick-block">
      <p className="text-[13px] leading-snug text-[#5A6267]">{t('frame.pick')}</p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {page.instances.map((instance) => (
          <li key={instance.instanceId}>
            <button
              type="button"
              className="pbe-row"
              data-testid={`pick-block-${instance.instanceId}`}
              onClick={() => dispatch({ type: 'widget/select', pageId: page.pageId, instanceId: instance.instanceId })}
            >
              {blockName(instance, t)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

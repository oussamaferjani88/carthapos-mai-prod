import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MousePointerClick } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderDispatch, useBuilderState } from '../../store/builderContext';
import { currentDocument } from '../../store/reducer';
import { useActivePage } from '../../store/selectors';
import { offeredProps, propsAfter } from '../inspector/cardOptions';
import { ContentTab } from '../inspector/ContentTab';
import { TicketSettings } from '../inspector/TicketSettings';
import { widgetDefinition } from '../../widgets/registry';
import { Fold, FoldGroup } from './Fold';
import type { WidgetInstance } from '../../contract/layoutDocument';

export interface PageSectionPanelProps {
  /** The page this section is about (`sales`, `dashboard`). */
  readonly pageId: string;
  /** i18n key prefix: `<prefix>.title`, `<prefix>.hint`, `<prefix>.missing`. */
  readonly copyKey: 'sale' | 'dashboardSection';
  /** Selects the block and shows it in the right panel's Bloc tab. */
  readonly onEditBlock?: () => void;
}

/**
 * A guided section for one POS page ("Vente", "Tableau de bord").
 *
 * Opening it brings that page onto the canvas, so every setting is seen as it
 * changes. Each block of the page gets its content settings right here, through
 * the SAME `ContentTab` the right panel uses: one form, one validation, one undo
 * path. Style, position and visibility stay one click away ("Modifier"), in the
 * right panel, so nothing the inspector offered is lost.
 */
export function PageSectionPanel({ pageId, copyKey, onEditBlock }: PageSectionPanelProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const state = useBuilderState();
  const document = currentDocument(state);
  const { enabledModules } = state.ui;
  const active = useActivePage();
  const page = document.pages.find((candidate) => candidate.pageId === pageId);

  // `undefined`: nothing chosen yet, the first block is open.
  const [openId, setOpenId] = useState<string | null | undefined>(undefined);

  // Show the page this section edits. Opening a section is a VIEW change: it must
  // not mark the design unsaved or add an undo step, so it sets the UI page
  // (`ui/setCurrentPage`), never the document's `activePageId`.
  useEffect(() => {
    if (page && active.pageId !== pageId) dispatch({ type: 'ui/setCurrentPage', pageId });
    // Only on arrival: switching page by hand afterwards must stick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId]);

  if (!page) {
    return (
      <div className="pbe-panel-scroll" data-testid={`panel-${copyKey}`}>
        <section className="pbe-card">
          <h2 className="pbe-section-title">{t(`${copyKey}.title`)}</h2>
          <p className="text-[12px] text-[#5A6267]">{t(`${copyKey}.missing`)}</p>
        </section>
      </div>
    );
  }

  const blocks = page.instances.filter(
    (instance) => instance.required !== true && (instance.type === 'cart' || offeredProps(instance, 'main', enabledModules).length > 0),
  );

  return (
    <div className="pbe-panel-scroll" data-testid={`panel-${copyKey}`}>
      <header className="px-3 pt-2">
        <h1 className="pbe-panel-title">{t(`${copyKey}.title`)}</h1>
        <p className="mt-1 text-[12px] text-[#5A6267]">{t(`${copyKey}.hint`)}</p>
      </header>

      <FoldGroup state={{ openId: openId === undefined ? (blocks[0]?.instanceId ?? null) : openId, setOpenId }}>
        {blocks.map((instance) => (
          <Fold
            key={instance.instanceId}
            id={instance.instanceId}
            title={instance.label ?? t(`palette.${widgetLabelKey(instance.type)}`)}
            value={instance.label ? null : blockDetail(instance, t)}
            valueIsContent
            testId={`section-block-${instance.instanceId}`}
            action={
              <button
                type="button"
                className="pbe-btn pbe-btn-ghost pbe-icon-btn"
                title={t('sectionBlock.editHint')}
                aria-label={t('sectionBlock.edit')}
                data-testid={`section-block-edit-${instance.instanceId}`}
                onClick={() => {
                  dispatch({ type: 'widget/select', pageId: page.pageId, instanceId: instance.instanceId });
                  onEditBlock?.();
                }}
              >
                <MousePointerClick aria-hidden />
              </button>
            }
          >
            {/* The block already pads; the tab's own padding is cancelled so fields get the width. */}
            <div className="-mx-3 -mb-3">
              {instance.type === 'cart' ? <TicketSettings instance={instance} /> : null}
              <ContentTab
                instance={instance}
                onCommitProp={(propName, value, gestureId) => {
                  dispatch({
                    type: 'widget/updateProps',
                    pageId: page.pageId,
                    instanceId: instance.instanceId,
                    props: propsAfter(instance, propName, value),
                    ...(gestureId === undefined ? {} : { gestureId }),
                  });
                }}
              />
            </div>
          </Fold>
        ))}
      </FoldGroup>

      {blocks.length === 0 ? <p className="px-1 text-[12px] text-[#5A6267]">{t('sectionBlock.empty')}</p> : null}
    </div>
  );
}

/**
 * What tells two blocks of the same kind apart: the card's own title or label
 * ("Revenus du jour"), else the name of its data source ("Santé du business").
 */
function blockDetail(instance: WidgetInstance, t: (key: string) => string): string | null {
  const props = instance.props as Record<string, unknown>;
  for (const key of ['label', 'title'] as const) {
    const value = props[key];
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  const source = props.source;
  if (typeof source !== 'string' || source === '') return null;
  const control = widgetDefinition(instance.type)?.props?.source?.control;
  if (!control || control.kind !== 'select') return null;
  const option = control.options.find((candidate) => candidate.value === source);
  return option ? t(option.labelKey) : null;
}

/** Same kebab-to-camel rule as the palette and the layers list. */
function widgetLabelKey(type: string): string {
  const camel = type.replace(/-([a-z0-9])/g, (_match, char: string) => char.toUpperCase());
  return `${camel}.name`;
}

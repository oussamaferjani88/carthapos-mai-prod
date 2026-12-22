import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LayoutTemplate } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { pageDisplayName } from './pageDisplayName';
import { useBuilderDispatch, useBuilderState } from '../../store/builderContext';
import { useActivePage } from '../../store/selectors';
import { currentDocument } from '../../store/reducer';
import { applyTemplate, SECTOR_TEMPLATES, type SectorId } from '../../templates/sectorTemplates';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { DesignGallery } from './DesignGallery';

/**
 * The Templates panel: replace this page's layout with one of six sector
 * templates.
 *
 * WHY A CONFIRM DIALOG. A template overwrites every widget on the current page.
 * There is no "merge" and no partial application, because a template that merged
 * would produce a layout neither the template author nor the operator chose.
 * The dialog names the page it will affect, and the apply is dispatched as
 * `document/replace`, which is undoable — so the worst case is one Ctrl+Z.
 *
 * WHY THE APPLY IS NOT IMMEDIATE ON CLICK. An accidental click must not cost the
 * session's layout. Two deliberate steps is the smallest barrier that is not
 * annoying.
 */
/**
 * The six sector templates (the starting point for a shop): applying one rebuilds the
 * pages for that trade. Used at the bottom of « Modèle et thème ».
 */
export function SectorTemplateList() {
  const { t, i18n } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const state = useBuilderState();
  const page = useActivePage();
  const document = currentDocument(state);
  const [pending, setPending] = useState<SectorId | null>(null);

  const apply = (id: SectorId) => {
    const next = applyTemplate(document, id);
    dispatch({ type: 'document/replace', document: next });
    setPending(null);
  };

  return (
    <>
      <ul className="flex flex-col gap-2" data-testid="sector-templates">
        {SECTOR_TEMPLATES.map((template) => (
          <li key={template.id}>
            <button
              type="button"
              className="flex w-full items-start gap-2 rounded-md border bg-card p-2 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => setPending(template.id)}
            >
              <LayoutTemplate aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{t(template.labelKey)}</span>
                <span className="block text-xs text-muted-foreground">
                  {t(template.descriptionKey)}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {pending ? (
        <ConfirmDialog
          open
          title={t('templates.confirmTitle', {
            page: pageDisplayName(page, t, i18n.language),
          })}
          description={t('templates.confirmBody')}
          confirmLabel={t('templates.apply')}
          cancelLabel={t('shell.cancel')}
          onConfirm={() => apply(pending)}
          onCancel={() => setPending(null)}
        />
      ) : null}
    </>
  );
}

export function TemplatesPanel() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  return (
    <section className="flex h-full flex-col gap-3 overflow-y-auto p-3" data-testid="panel-templates">
      {/* The six sector templates first (the starting point for a shop), then the
          whole-POS sale-screen styles. */}
      <header className="space-y-1">
        <h2 className="text-sm font-medium">{t('templates.title')}</h2>
        <p className="text-xs text-muted-foreground">{t('templates.hint')}</p>
      </header>
      <SectorTemplateList />
      <DesignGallery />
    </section>
  );
}

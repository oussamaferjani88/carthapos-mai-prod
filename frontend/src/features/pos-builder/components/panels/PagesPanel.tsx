import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { pageDisplayName } from './pageDisplayName';
import { isPageShown } from './pageKinds';
import { isModuleSetAvailable } from '../../registry/moduleIds';
import { useBuilderDispatch, useBuilderState } from '../../store/builderContext';
import { currentDocument } from '../../store/reducer';
import { useActivePage } from '../../store/selectors';

/**
 * The Pages panel: which page is being edited.
 *
 * Phase 4 scope is switching only. Add, rename, retarget and delete exist in the
 * reducer but are not surfaced here, on purpose — exposing a rename with no
 * validation and no confirmation would be worse than not exposing it, so the
 * panel shows the honest list and nothing more. `pages.hint` says so in as many
 * words.
 *
 * MODULE-GATED PAGES ARE NEVER ADDED HERE. A module's page (`pageCatalog.ts`)
 * is seeded automatically, once, when the builder mounts with that module
 * enabled — see `pageCatalog.ts`'s `addEnabledCatalogPages`, called from
 * `persistence/hydrate.ts`. There is deliberately no "add a page" control: the
 * operator's page set follows their module choice from the wizard, the same
 * way the real generated POS's nav follows it, and a manual add would let the
 * two drift apart. If a module is later disabled, its page is never removed —
 * it is flagged `suspended` below, same as a module-gated widget — so turning
 * the module back on always restores it exactly as the operator left it.
 *
 * Switching dispatches `page/activate`, which the reducer treats as UNDOABLE. It
 * should be: an operator switching to compare two layouts and switching back must
 * not cost them their place.
 */
export function PagesPanel({ bare = false }: { /** Inside a block that already has the title. */ readonly bare?: boolean } = {}) {
  const { t, i18n } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const state = useBuilderState();
  const active = useActivePage();
  const document = currentDocument(state);
  const pageIds = document.pages.map((page) => page.pageId);
  const pages = document.pages.filter((page) => isPageShown(page.pageId, pageIds));
  const enabledModules = state.ui.enabledModules;

  return (
    <section className={bare ? 'flex flex-col gap-3' : 'flex h-full flex-col gap-3 p-3'}>
      {bare ? null : (
        <header className="space-y-1">
          <h2 className="text-sm font-medium">{t('pages.title')}</h2>
          <p className="text-xs text-muted-foreground">{t('pages.hint')}</p>
        </header>
      )}

      <p className="text-xs text-muted-foreground">
        {t('pages.pageCount', { count: pages.length })}
      </p>

      <ul className="flex flex-col gap-1">
        {pages.map((page) => {
          const isActive = page.pageId === active.pageId;
          const suspended = !isModuleSetAvailable(page.requiredModules, enabledModules);
          return (
            <li key={page.pageId}>
              <button
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() =>
                  dispatch({ type: 'page/activate', pageId: page.pageId })
                }
                className="flex w-full items-center gap-2 rounded-md border p-2 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                style={
                  isActive
                    ? { background: 'var(--pb-primary-soft)', borderColor: 'var(--pb-primary)' }
                    : undefined
                }
              >
                {isActive ? (
                  <Check aria-hidden className="size-4 shrink-0" style={{ color: 'var(--pb-primary)' }} />
                ) : (
                  <span aria-hidden className="size-4 shrink-0" />
                )}
                <span className="min-w-0 flex-1 truncate">
                  {pageDisplayName(page, t, i18n.language)}
                </span>
                {suspended ? (
                  <span className="shrink-0 text-[10px] text-muted-foreground">{t('layers.suspended')}</span>
                ) : null}
              </button>
              {isActive ? (
                <p className="sr-only" role="status">
                  {t('pages.current')}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

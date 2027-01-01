import { Suspense, useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';

import { useTranslation } from 'react-i18next';
import { POS_BUILDER_NAMESPACE, registerBuilderI18n } from './i18n/register';
import { resolveSectorTemplateId } from './contract/legacyHydration';
import { BuilderProvider } from './store/BuilderProvider';
import { useBuilderDispatch, useBuilderDocument } from './store/builderContext';
import { SALES_PAGE_ID } from './templates/posPages';
import { PosBuilderShell } from './components/shell/PosBuilder';
import { PersistenceProvider } from './persistence/PersistenceProvider';
import { resolveInitialDocument, type HydrationResult } from './persistence/hydrate';
import type { LegacyConfiguration } from './contract/legacyAdapter';
import { attachDevDiag } from './utils/devDiag';
import './page-styles.css';
import './fonts/fonts.css';

registerBuilderI18n();

function BuilderLoading() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  return (
    <div className="flex h-full w-full items-center justify-center">
      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
      <span>{t('shell.loading')}</span>
    </div>
  );
}

/** The editor opens on the till screen: the page the shop uses all day (a view, not an edit). */
function OpenOnTill() {
  const dispatch = useBuilderDispatch();
  const hasTill = useBuilderDocument().pages.some((page) => page.pageId === SALES_PAGE_ID);
  useEffect(() => {
    if (hasTill) dispatch({ type: 'ui/setCurrentPage', pageId: SALES_PAGE_ID });
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

export interface PosBuilderAppProps {
  readonly onSave?: () => void;
  /** Called with the merged payload (legacy keys + validated layoutDocument). */
  readonly onPublish?: (configuration: LegacyConfiguration) => void;
  /** The legacy flat configuration the portal owns for this project. */
  readonly configuration?: LegacyConfiguration | null;
  /** Storage namespace: the portal's license/client id, not invented here. */
  readonly projectKey?: string;
  /**
   * Module slugs selected in the wizard's module-selection step. Used twice,
   * both ONLY at mount (see `BuilderProvider`'s note on `enabledModules` not
   * being reactive to later prop changes): `resolveInitialDocument` seeds the
   * module-gated pages this selection unlocks (`pageCatalog.ts`), and the
   * result is then forwarded verbatim to `BuilderProvider` for live gating
   * (the Widgets palette, the Layers panel's suspended flag, and so on).
   */
  readonly enabledModules?: readonly string[];
  /** The top bar's back arrow (absent: back to the portal dashboard). */
  readonly onExit?: () => void;
}

/**
 * The mounted builder behind the flag.
 *
 * Phase 7 hydration happens HERE, synchronously on mount: `resolveInitialDocument`
 * reads the draft/localStorage and the `configuration` prop, and seeds
 * `BuilderProvider` with the result so the canvas never paints a default first.
 * `PersistenceProvider` then owns the draft/history/publish/import seam for the
 * whole tree.
 */
export function PosBuilderApp({
  onSave,
  onPublish,
  configuration,
  projectKey,
  enabledModules,
  onExit,
}: PosBuilderAppProps) {
  const key = projectKey ?? 'unsaved';

  // Resolve hydration exactly once per mount: a later re-render (e.g. the page
  // updating `configHook.configuration`) must not re-read drafts or re-propose.
  const hydrationRef = useRef<HydrationResult | null>(null);
  if (hydrationRef.current === null) {
    hydrationRef.current = resolveInitialDocument({
      configuration: configuration ?? null,
      projectKey: key,
      enabledModules,
    });
  }
  const hydration = hydrationRef.current;

  return (
    <Suspense fallback={<BuilderLoading />}>
      <BuilderProvider
        document={hydration.initialDocument}
        enabledModules={enabledModules}
        trade={configuration?.sector === undefined ? null : resolveSectorTemplateId(configuration.sector)}
      >
        <OpenOnTill />
        <PersistenceProvider
          projectKey={key}
          configuration={configuration ?? null}
          onPublish={onPublish}
          onSave={onSave}
          initialProposal={hydration.proposal}
          initialNotice={hydration.notice}
        >
          <PosBuilderShell
            projectKey={key}
            onExit={onExit}
            // No draft and no stored layout: this project is being designed for the first time.
            firstRun={hydration.source === 'empty' || hydration.source === 'legacy'}
          />
        </PersistenceProvider>
      </BuilderProvider>
    </Suspense>
  );
}

export default PosBuilderApp;

attachDevDiag();

import { lazy, Suspense, useMemo, type ReactElement } from 'react';
import { Loader2 } from 'lucide-react';

import type { LegacyConfiguration } from './contract/legacyAdapter';
import { POS_BUILDER_V1 } from './config/featureFlag';

/**
 * The single lazy boundary between the legacy customizer and the builder.
 *
 * Both call sites in `src/pages/pos/POSGeneratorPage.tsx` go through this
 * component so there is exactly one place where the feature flag is read and
 * exactly one `React.lazy` call — which also makes the boundary testable
 * without mounting the whole generator page (and without the builder feature
 * folder importing the legacy customizer tree).
 *
 * Flag off (the default until Phase 8): the `legacy` element the caller passed
 * is rendered verbatim, so behaviour is byte-for-byte what it was before this
 * component existed. The builder module factory is never invoked, so its chunk
 * is never requested.
 *
 * Flag on: `PosBuilderApp` is loaded on demand. `Suspense` shows the fallback
 * while the chunk resolves, then the shell mounts.
 */
const PosBuilderApp = lazy(() => import('./PosBuilderApp'));

export interface PosBuilderEntryProps {
  /** The legacy customizer element, rendered only while the flag is off. */
  readonly legacy: ReactElement;
  /** Forwarded to whichever implementation is active. */
  readonly onSave: () => void;
  /** Called with the publish payload when the builder emits (flag on). */
  readonly onPublish?: (configuration: LegacyConfiguration) => void;
  /** The current legacy flat configuration (hydration + publish merge base). */
  readonly configuration?: LegacyConfiguration | null;
  /** Storage namespace: the portal's license/client id for this project. */
  readonly projectKey?: string;
  /**
   * Module slugs selected in the wizard's module-selection step (e.g.
   * `'inventory'`, `'kitchen'`), read once at mount to gate which widgets and
   * nav destinations the personalization phase offers.
   */
  readonly enabledModules?: readonly string[];
  /** The top bar's back arrow: leave the editor for the host's previous step. */
  readonly onExit?: () => void;
}

/**
 * Transient progress indicator shown while the builder chunk resolves.
 *
 * Intentionally untranslated: the builder namespace is registered by the chunk
 * itself (`registerBuilderI18n()` runs as its first statement), so any
 * `t()` call here would run before the bundle exists. The label is
 * `sr-only`, so nothing is visible.
 */
function BuilderFallback() {
  return (
    <div className="flex h-full w-full items-center justify-center" role="status" aria-busy="true">
      <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
      <span className="sr-only">Loading</span>
    </div>
  );
}

export function PosBuilderEntry({
  legacy,
  onSave,
  onPublish,
  configuration,
  projectKey,
  enabledModules,
  onExit,
}: PosBuilderEntryProps) {
  const appProps = useMemo(
    () => ({ onSave, onPublish, configuration, projectKey, enabledModules, onExit }),
    [onSave, onPublish, configuration, projectKey, enabledModules, onExit],
  );

  if (!POS_BUILDER_V1) {
    return legacy;
  }

  return (
    <Suspense fallback={<BuilderFallback />}>
      <PosBuilderApp {...appProps} />
    </Suspense>
  );
}

export default PosBuilderEntry;
import i18next from 'i18next';

import en from './en.json';
import fr from './fr.json';

/**
 * Registers the `posBuilder` namespace on demand (decision 1 / R11).
 *
 * Why this exists: `src/i18n/config.ts` statically imports both global locale
 * files, so anything added to them ships in the main chunk to every visitor.
 * Phase 1's 81 builder strings cost +5.20 kB raw / +1.78 kB gzip that way. The
 * builder's strings therefore live here instead, inside the builder feature
 * folder, and are attached to the already-initialised global i18next instance
 * with `addResourceBundle`.
 *
 * `i18next` is imported directly rather than `@/i18n/config` on purpose:
 * `src/main.tsx` initialises `@/i18n/config` at boot, so the default export
 * here IS that same singleton, and the builder stays inside its approved
 * import boundary (decision 5).
 *
 * Contract for the Phase 3 lazy entry: call `registerBuilderI18n()` as the very
 * first statement of the module, before the component renders, so no
 * translation lookup ever misses. It is synchronous and idempotent.
 */

export const POS_BUILDER_NAMESPACE = 'posBuilder';

/**
 * `moduleResolution: "bundler"` implies `resolveJsonModule`, which is why these
 * two imports need no extra compiler flag.
 */
const BUNDLES: Readonly<Record<string, Record<string, unknown>>> = { fr, en };

let registered = false;

/** Languages shipped with the builder. The global bundle has more. */
export const BUILDER_LOCALES = Object.keys(BUNDLES);

/**
 * Attaches every builder locale for `posBuilder`. Safe to call repeatedly;
 * subsequent calls are no-ops so a hot reload cannot double-attach.
 *
 * PRECONDITION: i18next must already be initialised. `init()` is what binds
 * `addResourceBundle` / `getResourceBundle` onto the instance - they are
 * `undefined` on a fresh i18next object. In the app this holds because
 * `src/main.tsx` imports `src/i18n/config.ts`, which calls `i18n.init()` at
 * module load, long before this lazy chunk resolves. The guard below turns an
 * import-order regression into an actionable message instead of a silent
 * no-op that would ship English keys to French users.
 */
export function registerBuilderI18n(): void {
  if (registered) return;

  if (typeof i18next.addResourceBundle !== 'function') {
    throw new Error(
      '[pos-builder] registerBuilderI18n() called before i18next.init(). ' +
        'src/i18n/config.ts must be imported first so the resource-bundle methods are bound.',
    );
  }

  for (const [language, bundle] of Object.entries(BUNDLES)) {
    i18next.addResourceBundle(language, POS_BUILDER_NAMESPACE, bundle, true, true);
  }
  registered = true;
}

/** Test seam: allows a suite to exercise the registration path repeatedly. */
export function resetBuilderI18nForTests(): void {
  registered = false;
}

import '@testing-library/jest-dom/vitest';

// The app's i18next instance, so `registerBuilderI18n()` finds a live instance the
// way it does at startup.
import i18next from 'i18next';
import '@/i18n/config';
import { registerBuilderI18n } from '../i18n/register';

/**
 * The builder's own translation bundle, registered for EVERY test.
 *
 * `PosBuilder.tsx` and `PosBuilderApp.tsx` call `registerBuilderI18n()` at module
 * scope, so in the running app the bundle is always present. A test that renders a
 * panel directly never loads those modules, and without this line `t('pages.title')`
 * returns the string `"pages.title"` — which still renders, still contains text, and
 * still satisfies an assertion like `getByRole('heading', { name: /./ })`.
 *
 * That is a silent false pass rather than a failure, which is worse: a panel whose
 * copy is broken would show up as a green test. Registering here means a missing or
 * misspelled key shows up as the literal key in the DOM, which the assertions below
 * and `shell/noRawKeyInRender.test.tsx` both look for.
 */
registerBuilderI18n();

// The app starts in French; the tests read its English texts unless they switch.
void i18next.changeLanguage('en');

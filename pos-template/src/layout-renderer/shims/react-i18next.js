/**
 * A minimal stand-in for `react-i18next`, aliased in vite.config.js for the
 * vendored pos-ui code. Only `useTranslation(namespace)` is used there; it returns
 * `{ t, i18n }` bound to the namespace and re-renders on a language change.
 */
import { useEffect, useMemo, useState } from 'react';

import i18n from './i18next';

export function useTranslation(namespace = 'translation') {
  const [language, setLanguage] = useState(i18n.language);
  useEffect(() => i18n.onLanguageChanged(setLanguage), []);
  const t = useMemo(
    () => (key, options) => i18n.t(key, options, namespace),
    // `language` is a dependency so a new `t` identity follows a language change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [namespace, language],
  );
  return { t, i18n, ready: true };
}

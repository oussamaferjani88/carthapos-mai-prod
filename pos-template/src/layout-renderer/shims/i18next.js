/**
 * A minimal stand-in for `i18next`, aliased in vite.config.js for the vendored pos-ui
 * code: resource bundles per language and namespace, `{{placeholders}}`, plural suffixes
 * (`_one`, `_other`…) and a language-change signal. The generated POS ships two languages
 * and needs none of the library's loading or detection.
 */
const FALLBACK_LANGUAGE = 'en';
/** language -> namespace -> nested messages */
const bundles = {};
const listeners = new Set();

function lookup(language, namespace, key) {
  let value = bundles[language]?.[namespace];
  for (const part of key.split('.')) {
    if (value === null || typeof value !== 'object' || !(part in value)) return undefined;
    value = value[part];
  }
  return typeof value === 'string' ? value : undefined;
}

function interpolate(text, options) {
  return text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (match, name) =>
    options && options[name] !== undefined && options[name] !== null ? String(options[name]) : match);
}

const i18n = {
  language: 'fr',
  languages: ['fr', FALLBACK_LANGUAGE],

  addResourceBundle(language, namespace, messages) {
    bundles[language] = bundles[language] || {};
    bundles[language][namespace] = { ...(bundles[language][namespace] || {}), ...messages };
    return i18n;
  },

  changeLanguage(language) {
    if (typeof language === 'string' && language) {
      i18n.language = language.slice(0, 2).toLowerCase();
      i18n.languages = [i18n.language, FALLBACK_LANGUAGE];
      listeners.forEach((listener) => listener(i18n.language));
    }
    return Promise.resolve(i18n.t);
  },

  /** Subscribes to language changes; returns the unsubscribe function. */
  onLanguageChanged(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  t(key, options = {}, defaultNamespace = 'translation') {
    const namespace = options.ns || defaultNamespace;
    const candidates = [];
    if (typeof options.count === 'number') {
      for (const language of [i18n.language, FALLBACK_LANGUAGE]) {
        let category = 'other';
        try {
          category = new Intl.PluralRules(language).select(options.count);
        } catch {
          // An unknown language code: the general form.
        }
        candidates.push([language, `${key}_${category}`], [language, `${key}_other`]);
      }
    }
    candidates.push([i18n.language, key], [FALLBACK_LANGUAGE, key]);
    for (const [language, candidate] of candidates) {
      const text = lookup(language, namespace, candidate);
      if (text !== undefined) return interpolate(text, options);
    }
    return options.defaultValue !== undefined ? interpolate(String(options.defaultValue), options) : key;
  },

  init: () => Promise.resolve(i18n.t),
  use: () => i18n,
};

export default i18n;

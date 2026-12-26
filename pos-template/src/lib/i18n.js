/**
 * The till's language on the screens. Same rules and same dictionaries as the main process
 * (src/electron/i18n/index.cjs): the French text is the key, and what is stored or compared
 * stays in French. main.jsx sets the language before it loads the App, so a text at the top
 * of a file is translated too; changing the language reloads the window.
 */
import ar from '../electron/i18n/ar.json';
import en from '../electron/i18n/en.json';

export const LANGUAGES = [
  { id: 'fr', name: 'Français' },
  { id: 'en', name: 'English' },
  { id: 'ar', name: 'العربية' },
];
const dictionaries = { en, ar };
const LOCALES = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-TN' };
let language = 'fr';

export const supported = (code) => {
  const short = String(code || '').slice(0, 2).toLowerCase();
  return LANGUAGES.some((one) => one.id === short) ? short : 'fr';
};

export function setLanguage(code) {
  language = supported(code);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  }
  return language;
}
export const getLanguage = () => language;
export const getLocale = () => LOCALES[language];
/** Figures inside an Arabic sentence: « -5.50 DT » keeps its order (invisible marks). */
export const figures = (text) => (language === 'ar' ? `\u2066${text}\u2069` : text);

export const isRtl = () => language === 'ar';

export function tr(text, values) {
  if (typeof text !== 'string') return text;
  const found = dictionaries[language]?.[text] ?? text;
  if (!values) return found;
  return found.replace(/\{(\w+)\}/g, (whole, name) => {
    if (!(name in values)) return whole;
    const value = values[name];
    return value === null || value === undefined || typeof value === 'boolean' ? '' : String(value);
  });
}

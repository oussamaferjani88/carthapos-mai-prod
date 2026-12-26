/**
 * The till's language in the main process: messages, printed tickets, exported files.
 * The French text in the code is the key: `tr('Stock insuffisant pour {name}', { name })`.
 * en.json and ar.json hold the translations, for the screens too (src/lib/i18n.js).
 * What is stored or compared stays in French: translate when showing it, never when saving it.
 */
const dictionaries = { en: require('./en.json'), ar: require('./ar.json') };
const LANGUAGES = ['fr', 'en', 'ar'];
/** ar-TN writes 123, as Tunisian shops do, not ١٢٣. */
const LOCALES = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-TN' };
let language = 'fr';

const supported = (code) => {
  const short = String(code || '').slice(0, 2).toLowerCase();
  return LANGUAGES.includes(short) ? short : 'fr';
};
const setLanguage = (code) => { language = supported(code); return language; };
const getLanguage = () => language;
const getLocale = () => LOCALES[language];
const isRtl = () => language === 'ar';

function tr(text, values) {
  if (typeof text !== 'string') return text;
  const found = dictionaries[language]?.[text] ?? text;
  if (!values) return found;
  return found.replace(/\{(\w+)\}/g, (whole, name) => {
    if (!(name in values)) return whole;
    const value = values[name];
    return value === null || value === undefined || typeof value === 'boolean' ? '' : String(value);
  });
}

module.exports = { LANGUAGES, tr, setLanguage, getLanguage, getLocale, isRtl, supported };

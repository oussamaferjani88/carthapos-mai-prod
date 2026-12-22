/**
 * The brand panel's POS-backed select options.
 *
 * The generated POS accepts exactly these values
 * (`pos-template/src/pages/Settings.jsx:27-39`): TND, EUR, USD, GBP, CHF and
 * fr, en, es, de. Anything else would be saved but never read, so the panel
 * offers only what the POS will honour.
 *
 * Kept OUT of `BrandPanel.tsx` so the component file exports a single component
 * and stays fast-refresh-safe.
 */

/** The 5 currencies the POS select accepts. */
export const POS_CURRENCIES: readonly string[] = ['TND', 'EUR', 'USD', 'GBP', 'CHF'];

/** The 4 languages the POS select accepts. */
export const POS_LANGUAGES: readonly string[] = ['fr', 'en', 'es', 'de'];

/** Display labels for `POS_LANGUAGES`. */
export const POS_LANGUAGE_LABEL: Readonly<Record<string, string>> = {
  fr: 'Français',
  en: 'English',
  es: 'Español',
  de: 'Deutsch',
};
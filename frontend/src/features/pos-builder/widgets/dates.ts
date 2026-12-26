/**
 * How the widgets write a date, for the language they are shown in. Arabic is the till's
 * (the editor itself speaks French and English): `ar-TN` keeps the digits 0-9.
 */
export function dateLocale(language: string | undefined): string {
  if (language?.startsWith('ar')) return 'ar-TN';
  return language?.startsWith('en') ? 'en-GB' : 'fr-FR';
}

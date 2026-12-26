import { tr, getLocale } from '@/lib/i18n';
/** Words and calls shared by the backup screens (electron/backup/ does the work). */

export const dateText = (value) => new Date(value).toLocaleString(getLocale(), { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export const sizeText = (bytes) => (bytes >= 1024 * 1024 ? tr('{v} Mo', { v: (bytes / 1024 / 1024).toFixed(1).replace('.', ',') }) : tr('{v} Ko', { v: Math.max(1, Math.round(bytes / 1024)) }));

/** « aujourd'hui », « hier », « il y a 9 jours », counted in days of the calendar. */
export function agoText(value, now = new Date()) {
  const midnight = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(new Date(value))) / 86400000);
  if (days <= 0) return tr('aujourd\'hui');
  return days === 1 ? tr('hier') : tr('il y a {days} jours', { days });
}

/** Calls the main process: its answer, or an Error with its words; null when the owner closed the window. */
export async function callBackup(name, options) {
  const result = await window.electronAPI[name](options);
  if (!result?.ok) throw new Error(result?.message || tr('La sauvegarde ne répond pas'));
  return result.canceled ? null : result;
}

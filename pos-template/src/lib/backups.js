/** Words and calls shared by the backup screens (electron/backup/ does the work). */

export const dateText = (value) => new Date(value).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export const sizeText = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(bytes / 1024))} Ko`);

/** « aujourd'hui », « hier », « il y a 9 jours », counted in days of the calendar. */
export function agoText(value, now = new Date()) {
  const midnight = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(new Date(value))) / 86400000);
  if (days <= 0) return 'aujourd\'hui';
  return days === 1 ? 'hier' : `il y a ${days} jours`;
}

/** Calls the main process: its answer, or an Error with its words; null when the owner closed the window. */
export async function callBackup(name, options) {
  const result = await window.electronAPI[name](options);
  if (!result?.ok) throw new Error(result?.message || 'La sauvegarde ne répond pas');
  return result.canceled ? null : result;
}

/**
 * The database writes its times in UTC without saying so (« 2026-12-18 17:25:04 »), which
 * `new Date()` takes for local time: an hour off in Tunisia. Every stored time goes through here.
 */
export function fromDb(stamp) {
  const text = String(stamp ?? '').trim();
  return new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(text) ? `${text.replace(' ', 'T')}Z` : stamp);
}

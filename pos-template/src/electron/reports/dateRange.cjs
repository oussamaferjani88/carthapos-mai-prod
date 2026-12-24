/**
 * The days a report covers, in the shop's own time: both ends are days (« 2026-12-23 ») and
 * both are included. Never through toISOString(), which is the day in London: at midnight in
 * Tunis it is still the day before there.
 */

const pad = (value) => String(value).padStart(2, '0');
/** A Date's day on the shop's clock. */
const localDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value ?? '').slice(0, 10));

function dateRange(period, customStart, customEnd, now = new Date()) {
  const [year, month, date] = [now.getFullYear(), now.getMonth(), now.getDate()];
  const day = (y, m, d) => localDay(new Date(y, m, d));
  const weekday = now.getDay() || 7; // Monday is 1
  const today = localDay(now);
  switch (period) {
    case 'today': return { start: today, end: today };
    case 'yesterday': return { start: day(year, month, date - 1), end: day(year, month, date - 1) };
    case 'this_week': return { start: day(year, month, date - weekday + 1), end: today };
    case 'last_week': return { start: day(year, month, date - weekday - 6), end: day(year, month, date - weekday) };
    case 'last_month': return { start: day(year, month - 1, 1), end: day(year, month, 0) };
    case 'this_year': return { start: day(year, 0, 1), end: today };
    case 'last_year': return { start: day(year - 1, 0, 1), end: day(year - 1, 11, 31) };
    case 'custom': return {
      start: isDay(customStart) ? String(customStart).slice(0, 10) : day(year, month, 1),
      end: isDay(customEnd) ? String(customEnd).slice(0, 10) : today,
    };
    default: return { start: day(year, month, 1), end: today }; // this month
  }
}

/** The same number of days, just before. Days are counted in UTC, where each one has 24 hours. */
function previousRange({ start, end }) {
  const DAY = 86400000;
  const first = Date.parse(start);
  const days = Math.round((Date.parse(end) - first) / DAY) + 1;
  const text = (ms) => new Date(ms).toISOString().slice(0, 10);
  return { start: text(first - days * DAY), end: text(first - DAY) };
}

module.exports = { dateRange, previousRange, localDay };

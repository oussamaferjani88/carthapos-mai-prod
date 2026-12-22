/**
 * Business time and revenue rules for the warehouse load.
 *
 * Time. The POS writes every timestamp it records itself (sales, sale lines, kitchen
 * orders, customers, products) with SQLite's CURRENT_TIMESTAMP / datetime('now') or an
 * ISO string, and the export prints them with strftime: naive strings in UTC. A shop's
 * day and hour are local, so these are converted to the shop's timezone before the day
 * key (dim_time) and the hour are taken. The exception is a time a person typed in
 * (an appointment's date): it is already local and is kept as written.
 *
 * Timezone. metadata.json carries the shop's timezone. Until 2026-12 the generator wrote
 * "Europe/Paris" for every app as an unchosen default (no screen let anyone pick it),
 * while the clients are in Tunisia; that value is read as Africa/Tunis. A missing or
 * unknown zone falls back to Africa/Tunis too.
 *
 * Revenue. Only a sale that was paid counts: 'paid' or 'completed'. A pending (unpaid),
 * cancelled, refunded or voided sale, and its lines, stay out of the revenue facts. A
 * sale without a status (an export older than the status column) counts, as before.
 */
const { parseDate } = require('./bi-data-utils');

const DEFAULT_TIMEZONE = 'Africa/Tunis';
const LEGACY_DEFAULT_TIMEZONE = 'Europe/Paris';

/** Columns a person typed in local time; every other date column is UTC. */
const LOCAL_TIME_COLUMNS = {
  appointments: ['appointment_date'],
  purchases: ['purchase_date'],
};

/** 'refund' is a return: a sale of its own with negative amounts, so revenue comes out net. */
const REVENUE_SALE_STATUSES = new Set(['paid', 'completed', 'refund']);

const formatters = new Map();
function formatterFor(timeZone) {
  if (!formatters.has(timeZone)) {
    formatters.set(timeZone, new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
    }));
  }
  return formatters.get(timeZone);
}

function isValidTimezone(tz) {
  if (!tz || typeof tz !== 'string') return false;
  try {
    formatterFor(tz);
    return true;
  } catch {
    return false;
  }
}

/** The shop's timezone from the export metadata (see the header for the rules). */
function businessTimezone(metadata) {
  const tz = metadata && metadata.timezone;
  if (!tz || tz === LEGACY_DEFAULT_TIMEZONE) return DEFAULT_TIMEZONE;
  return isValidTimezone(tz) ? tz : DEFAULT_TIMEZONE;
}

function isUtcColumn(dataset, column) {
  const local = LOCAL_TIME_COLUMNS[dataset];
  return !(local && local.includes(column));
}

/**
 * The local day ('YYYY-MM-DD') and hour (0-23) of a POS date value, or null when the
 * value is empty or not a real date. A date without a time is a day: it is not shifted.
 */
function localParts(value, { utc, timeZone }) {
  const parsed = parseDate(value);
  if (!parsed.dt) return null;
  const hasTime = /[ T]\d{1,2}:\d{2}/.test(parsed.value);
  if (!utc || !hasTime) {
    return { day: parsed.value.substring(0, 10), hour: hasTime ? parsed.dt.getUTCHours() : null };
  }
  const parts = {};
  for (const p of formatterFor(timeZone).formatToParts(parsed.dt)) parts[p.type] = p.value;
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

/** dim_time id (yyyymmdd) of a 'YYYY-MM-DD' day, or null. */
function dayId(day) {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  return Number(day.replace(/-/g, ''));
}

/** A UTC naive POS timestamp as an instant (Date), or null. Never the server's own zone. */
function utcInstant(value) {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  if (!s) return null;
  const parsed = parseDate(s);
  if (parsed.dt) return parsed.dt;
  // An ISO string with its own offset or milliseconds (e.g. "…T06:05:22.123Z").
  if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)) {
    const dt = new Date(s);
    return isNaN(dt.getTime()) ? null : dt;
  }
  return null;
}

/** True when a sale row counts as revenue. */
function countsAsRevenue(saleRow) {
  const status = saleRow && saleRow.status;
  if (status === null || status === undefined || String(status).trim() === '') return true;
  return REVENUE_SALE_STATUSES.has(String(status).trim().toLowerCase());
}

/** The sale ids (strings) of the sales that do not count as revenue. */
function nonRevenueSaleIds(salesRows) {
  const ids = new Set();
  for (const row of salesRows || []) {
    if (row && row.sale_id != null && !countsAsRevenue(row)) ids.add(String(row.sale_id));
  }
  return ids;
}

module.exports = {
  DEFAULT_TIMEZONE,
  LOCAL_TIME_COLUMNS,
  REVENUE_SALE_STATUSES,
  businessTimezone,
  isUtcColumn,
  localParts,
  dayId,
  utcInstant,
  countsAsRevenue,
  nonRevenueSaleIds,
};

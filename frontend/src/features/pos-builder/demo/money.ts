/**
 * Integer-cent money for the preview demo.
 *
 * WHY CENTS. The demo accumulates totals — a sale line, a cart subtotal, a daily
 * revenue — and binary floating point cannot represent most decimal money
 * exactly (`0.1 + 0.2 === 0.30000000000000004`). Every amount that the demo stores
 * or sums is therefore an INTEGER number of cents, and only the final display
 * step converts to a decimal string. That is the whole reason this module exists
 * rather than calling `Number(x).toFixed(2)` at each call site.
 *
 * FORMATTING IS DELEGATED. The demo never invents a currency format; the widgets
 * already render money with the brand currency and its `before`/`after` position
 * (`KpiTile`, `Cart`, `RankedList`, `RecentTransactions`, `ProductGrid` each carry
 * a local `formatAmount`). {@link formatCents} reproduces that SAME convention —
 * `EUR1247.50` when the position is `before`, `1247.50 EUR` when it is `after` —
 * so the demo cannot disagree with the widget that prints it.
 */

/**
 * Parses a decimal money value into integer cents, rounding half up.
 *
 * A `number` is scaled and rounded once; a string is parsed digit-by-digit so a
 * value like `"1.005"` does not inherit the float error of `1.005 * 100`. A
 * malformed value yields `0` rather than `NaN`, so a demo total can never become
 * `NaN` and blank a screen.
 */
export function toCents(value: string | number): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.round(value * 100) : 0;
  }

  const text = value.trim().replace(',', '.');
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) {
    const parsed = Number(text);
    return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
  }

  const sign = match[1] ? -1 : 1;
  const whole = Number.parseInt(match[2]!, 10);
  const fraction = match[3] ?? '';
  const cents = Number.parseInt((fraction + '00').slice(0, 2), 10);
  // Round half-up on the third decimal so `1.005` becomes `101` cents, not `100`.
  const roundUp = Number.parseInt(fraction.charAt(2) || '0', 10) >= 5 ? 1 : 0;
  return sign * (whole * 100 + cents + roundUp);
}

/** The inverse of {@link toCents}: a fixed two-decimal string, e.g. `"12.50"`. */
export function fromCents(cents: number): string {
  const rounded = Math.round(cents);
  const sign = rounded < 0 ? '-' : '';
  const absolute = Math.abs(rounded);
  const whole = Math.floor(absolute / 100);
  const fraction = String(absolute % 100).padStart(2, '0');
  return `${sign}${whole}.${fraction}`;
}

/**
 * A safe integer sum. Because the inputs are already cents, the addition is
 * exact — this is the "no float drift" guarantee the demo depends on, not a
 * convenience wrapper.
 */
export function sumCents(values: readonly number[]): number {
  let total = 0;
  for (const value of values) total += Math.round(value);
  return total;
}

/**
 * Formats integer cents with the brand currency, mirroring the widgets' own
 * `formatAmount`: `before` -> `€12.50`, `after` -> `12.50 €` (`withCurrency`).
 */
export function formatCents(
  cents: number,
  currency: string,
  position: 'before' | 'after' = 'before',
): string {
  return withCurrency(fromCents(cents), currency, position);
}

/** ISO codes shown as the sign a customer reads on a till or a ticket. */
const CURRENCY_SIGNS: Readonly<Record<string, string>> = {
  EUR: '€',
  USD: '$',
  CAD: '$',
  GBP: '£',
  TND: 'DT',
  MAD: 'DH',
  DZD: 'DA',
  XOF: 'FCFA',
};

/** The sign for an ISO code ('EUR' -> '€', 'TND' -> 'DT'); anything else as given. */
export function currencySign(currency: string): string {
  return CURRENCY_SIGNS[String(currency).toUpperCase()] ?? currency;
}

/**
 * Figures inside an Arabic page: « −5.50 DT » keeps its order. The marks are invisible
 * (Unicode isolates) and are only added on a page read from right to left (the till's Arabic).
 */
export function figures(text: string): string {
  return typeof document !== 'undefined' && document.documentElement.dir === 'rtl' ? `\u2066${text}\u2069` : text;
}

/**
 * An amount with its currency sign: `before` -> '€12.50' (a one-character sign sticks
 * to the figure) or 'DT 12.50'; `after` -> '12.50 €'. The code alone ('EUR12.50') read
 * as a bug on a till.
 */
export function withCurrency(amount: string, currency: string, position: 'before' | 'after'): string {
  const sign = currencySign(currency);
  if (position === 'before') return figures(sign.length === 1 ? `${sign}${amount}` : `${sign} ${amount}`);
  return figures(`${amount} ${sign}`);
}

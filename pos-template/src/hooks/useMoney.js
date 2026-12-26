import { useCallback } from 'react';

import { formatReceiptMoney } from '../lib/receiptPrint';
import { figures } from '../lib/i18n';
import { getCurrencySymbol } from '../utils/currency';
import { useAppConfig } from './useAppConfig';

/** Money as the shop's design writes it: « 12.50 DT ». */
export function useMoney() {
  const { config } = useAppConfig();
  const locale = config?.layout?.document?.tokens?.locale ?? {};
  const currency = getCurrencySymbol(locale.currency || config?.theme?.currency || 'TND');
  const position = locale.currencyPosition || config?.theme?.currencyPosition || 'after';
  const moneyCents = useCallback((cents) => figures(formatReceiptMoney(cents, currency, position)), [currency, position]);
  return { moneyCents, currency, position };
}

/** « 12,5 » typed by the owner -> 1250; null when it is not a price. */
export function centsFromText(text) {
  const clean = String(text ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (clean === '') return 0;
  return /^\d{1,6}(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
}

/** 1250 -> « 12.50 », for a price field. */
export const textFromCents = (cents) => (cents ? (cents / 100).toFixed(2) : '');

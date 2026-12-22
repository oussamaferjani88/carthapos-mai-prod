import { describe, expect, it } from 'vitest';

import { formatCents, withCurrency, currencySign, fromCents, sumCents, toCents } from './money';

describe('toCents', () => {
  it('scales a decimal number to cents', () => {
    expect(toCents(12.5)).toBe(1250);
    expect(toCents(0)).toBe(0);
    expect(toCents(2.5)).toBe(250);
  });

  it('parses a string without inheriting float error', () => {
    expect(toCents('12.50')).toBe(1250);
    expect(toCents('0.1')).toBe(10);
    expect(toCents('0.2')).toBe(20);
    expect(toCents('1.005')).toBe(101);
    expect(toCents('12,50')).toBe(1250);
  });

  it('returns 0 for a malformed value instead of NaN', () => {
    expect(toCents('garbage')).toBe(0);
    expect(toCents(Number.NaN)).toBe(0);
    expect(toCents(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('fromCents', () => {
  it('renders an exact two-decimal string', () => {
    expect(fromCents(1250)).toBe('12.50');
    expect(fromCents(5)).toBe('0.05');
    expect(fromCents(0)).toBe('0.00');
    expect(fromCents(-250)).toBe('-2.50');
  });
});

describe('sumCents', () => {
  it('adds cents exactly, with no float drift', () => {
    // The classic failure: 0.1 + 0.2 === 0.30000000000000004.
    expect(sumCents([toCents('0.1'), toCents('0.2')])).toBe(toCents('0.3'));
    expect(sumCents([toCents('0.1'), toCents('0.2')])).toBe(30);
  });

  it('sums the seed sales to the reference amount', () => {
    expect(sumCents([4580, 2350, 6720, 1290, 8930])).toBe(23870);
  });
});

describe('formatCents', () => {
  it('prefixes the currency by default (matching the widgets)', () => {
    expect(formatCents(124750, 'EUR')).toBe('€1247.50');
  });

  it('suffixes the currency when the position says so', () => {
    expect(formatCents(124750, 'EUR', 'after')).toBe('1247.50 €');
  });
});

describe('currency signs (a till shows €, not the ISO code)', () => {
  it('shows the sign for the common codes, before or after the figure', () => {
    expect(withCurrency('12.50', 'EUR', 'before')).toBe('€12.50');
    expect(withCurrency('12.50', 'eur', 'after')).toBe('12.50 €');
    expect(withCurrency('12.500', 'TND', 'after')).toBe('12.500 DT');
    expect(withCurrency('12.50', 'TND', 'before')).toBe('DT 12.50'); // a word keeps its space
    expect(currencySign('MAD')).toBe('DH');
  });

  it('keeps an unknown code as given', () => {
    expect(withCurrency('3.00', 'SEK', 'after')).toBe('3.00 SEK');
    expect(formatCents(300, 'SEK', 'before')).toBe('SEK 3.00');
  });
});


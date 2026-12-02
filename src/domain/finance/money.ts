/**
 * Money primitives. All monetary values in SpendLens are integers in the
 * currency's minor unit (e.g. centavos for PHP). Floats are never used for
 * money. Ratios (percentages) may be floats because they are display-only.
 */

export type Minor = number;

/** ISO 4217 minor-unit exponents for currencies we know about. Default is 2. */
const MINOR_UNIT_EXPONENT: Record<string, number> = {
  PHP: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  SGD: 2,
  AUD: 2,
  CAD: 2,
  HKD: 2,
  MYR: 2,
  THB: 2,
  IDR: 2,
  VND: 0,
  JPY: 0,
  KRW: 0,
};

export const SUPPORTED_CURRENCIES = Object.keys(MINOR_UNIT_EXPONENT);

export function isSupportedCurrency(code: string): boolean {
  return code in MINOR_UNIT_EXPONENT;
}

export function minorExponent(currency: string): number {
  return MINOR_UNIT_EXPONENT[currency] ?? 2;
}

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MoneyError';
  }
}

/** Throws unless value is a safe integer. Use at every boundary that accepts money. */
export function assertMinor(value: number, label = 'amount'): asserts value is Minor {
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError(`${label} must be an integer number of minor units, got ${value}`);
  }
}

export function assertPositiveMinor(value: number, label = 'amount'): void {
  assertMinor(value, label);
  if (value <= 0) throw new MoneyError(`${label} must be greater than zero`);
}

export function sum(values: readonly Minor[]): Minor {
  let total = 0;
  for (const v of values) {
    assertMinor(v);
    total += v;
  }
  assertMinor(total, 'sum');
  return total;
}

export function multiply(amount: Minor, quantity: number): Minor {
  assertMinor(amount);
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    throw new MoneyError(`quantity must be a non-negative integer, got ${quantity}`);
  }
  const result = amount * quantity;
  assertMinor(result, 'product');
  return result;
}

/**
 * Parses a user-typed decimal string ("1,234.50") into minor units without
 * floating-point arithmetic. Returns null for invalid input.
 */
export function parseMoney(input: string, currency = 'PHP'): Minor | null {
  const exp = minorExponent(currency);
  const cleaned = input.replace(/[\s,]/g, '').replace(/^[^\d.-]+/, '');
  if (cleaned === '' || cleaned === '.' || cleaned === '-') return null;
  const match = /^(-)?(\d*)(?:\.(\d*))?$/.exec(cleaned);
  if (!match) return null;
  const [, neg, whole = '', frac = ''] = match;
  if (frac.length > exp) return null;
  const digits = (whole === '' ? '0' : whole) + frac.padEnd(exp, '0');
  const value = Number(digits);
  if (!Number.isSafeInteger(value)) return null;
  return neg ? -value : value;
}

/** Converts minor units to a plain decimal string ("1234.50"). */
export function toDecimalString(amount: Minor, currency = 'PHP'): string {
  assertMinor(amount);
  const exp = minorExponent(currency);
  const negative = amount < 0;
  const abs = Math.abs(amount).toString().padStart(exp + 1, '0');
  const whole = exp === 0 ? abs : abs.slice(0, -exp);
  const frac = exp === 0 ? '' : abs.slice(-exp);
  return `${negative ? '-' : ''}${whole}${frac ? `.${frac}` : ''}`;
}

/** Converts a whole major-unit integer (e.g. 500 pesos) to minor units. */
export function fromMajor(major: number, currency = 'PHP'): Minor {
  if (!Number.isSafeInteger(major)) throw new MoneyError('fromMajor expects an integer');
  return major * 10 ** minorExponent(currency);
}

export interface FormatOptions {
  locale?: string;
  /** Hide minor digits when they are zero (PHP 1,250 instead of PHP 1,250.00). */
  compact?: boolean;
  signDisplay?: 'auto' | 'always' | 'exceptZero';
}

/** Formats minor units for display. Uses string math, then Intl only for grouping. */
export function formatMoney(amount: Minor, currency = 'PHP', options: FormatOptions = {}): string {
  assertMinor(amount);
  const exp = minorExponent(currency);
  const decimal = toDecimalString(Math.abs(amount), currency);
  const [whole = '0', frac = ''] = decimal.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const showFrac = exp > 0 && !(options.compact && /^0+$/.test(frac));
  const symbol = currencySymbol(currency);
  const sign =
    amount < 0 ? '−' : options.signDisplay === 'always' || (options.signDisplay === 'exceptZero' && amount !== 0) ? '+' : '';
  return `${sign}${symbol}${grouped}${showFrac ? `.${frac}` : ''}`;
}

const SYMBOLS: Record<string, string> = {
  PHP: '₱',
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  KRW: '₩',
  SGD: 'S$',
  AUD: 'A$',
  CAD: 'C$',
  HKD: 'HK$',
  MYR: 'RM',
  THB: '฿',
  IDR: 'Rp',
  VND: '₫',
};

export function currencySymbol(currency: string): string {
  return SYMBOLS[currency] ?? `${currency} `;
}

/**
 * Splits `total` across `weights` so the parts are integers that sum exactly
 * to `total` (largest-remainder method, BigInt intermediate to avoid overflow).
 * Ties in remainder go to the earliest index, which makes results deterministic.
 */
export function allocateProportionally(total: Minor, weights: readonly number[]): Minor[] {
  assertMinor(total, 'total');
  if (weights.length === 0) return [];
  weights.forEach((w) => {
    if (!Number.isSafeInteger(w) || w < 0) throw new MoneyError('weights must be non-negative integers');
  });
  const weightSum = weights.reduce((a, b) => a + b, 0);
  if (weightSum === 0) {
    // Fall back to an even split.
    return allocateProportionally(
      total,
      weights.map(() => 1),
    );
  }
  const negative = total < 0;
  const absTotal = BigInt(Math.abs(total));
  const wSum = BigInt(weightSum);
  const base: bigint[] = [];
  const remainders: { index: number; rem: bigint }[] = [];
  weights.forEach((w, index) => {
    const numerator = absTotal * BigInt(w);
    base.push(numerator / wSum);
    remainders.push({ index, rem: numerator % wSum });
  });
  let leftover = absTotal - base.reduce((a, b) => a + b, 0n);
  remainders.sort((a, b) => (b.rem === a.rem ? a.index - b.index : b.rem > a.rem ? 1 : -1));
  for (const r of remainders) {
    if (leftover === 0n) break;
    base[r.index] = (base[r.index] ?? 0n) + 1n;
    leftover -= 1n;
  }
  return base.map((b) => (negative ? -Number(b) : Number(b)));
}

/** Ratio of used/limit as a float for display (0.92 = 92%). Returns null when limit <= 0. */
export function ratio(used: Minor, limit: Minor): number | null {
  if (limit <= 0) return null;
  return used / limit;
}

export function percentLabel(r: number | null): string {
  if (r === null) return '—';
  return `${Math.round(r * 100)}%`;
}

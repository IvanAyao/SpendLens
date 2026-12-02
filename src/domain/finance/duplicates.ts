/**
 * Duplicate detection. Exact duplicates (same receipt reference or image hash)
 * are blocked. Similar transactions are only *suggested*; legitimate repeat
 * purchases are never merged or deleted automatically.
 */
import { daysBetweenInclusive, type ISODate } from './dates';
import type { Minor } from './money';
import type { Receipt, Transaction } from './types';

export interface ReceiptFingerprint {
  reference?: string;
  imageHash?: string;
  merchant?: string;
  date?: ISODate;
  total: Minor;
}

const norm = (s?: string) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** Returns an existing receipt that is certainly the same document. */
export function findExactDuplicateReceipt(fp: ReceiptFingerprint, receipts: readonly Receipt[]): Receipt | undefined {
  return receipts.find(
    (r) =>
      (fp.imageHash && r.imageHash === fp.imageHash) ||
      (fp.reference && r.reference && norm(r.reference) === norm(fp.reference) && norm(r.merchant) === norm(fp.merchant)),
  );
}

/** Probable duplicates: same merchant, same amount, within a day. For a warning only. */
export function findProbableDuplicates(
  fp: ReceiptFingerprint,
  transactions: readonly Transaction[],
): Transaction[] {
  if (!fp.date) return [];
  return transactions.filter(
    (t) =>
      t.type === 'expense' &&
      t.status === 'confirmed' &&
      t.amount === fp.total &&
      norm(t.merchant) === norm(fp.merchant) &&
      norm(fp.merchant) !== '' &&
      daysBetweenInclusive(t.date < fp.date! ? t.date : fp.date!, t.date < fp.date! ? fp.date! : t.date) <= 2,
  );
}

/**
 * Estimated transactions this receipt may be the real version of (scanned a
 * product earlier, now scanning its receipt). The user chooses whether to
 * update one; nothing is merged automatically.
 */
export function findEstimatedMatches(
  fp: ReceiptFingerprint,
  transactions: readonly Transaction[],
  windowDays = 3,
): Transaction[] {
  if (!fp.date) return [];
  return transactions.filter((t) => {
    if (t.type !== 'expense' || t.status !== 'estimated' || t.receiptId) return false;
    const [a, b] = t.date < fp.date! ? [t.date, fp.date!] : [fp.date!, t.date];
    if (daysBetweenInclusive(a, b) > windowDays) return false;
    const sameMerchant = norm(t.merchant) !== '' && norm(t.merchant) === norm(fp.merchant);
    const closeAmount = Math.abs(t.amount - fp.total) * 100 <= Math.max(t.amount, fp.total) * 30;
    return sameMerchant || closeAmount;
  });
}

/**
 * Receipt validation and category allocation.
 *
 * The amount recorded is the final amount paid — never cash tendered, change,
 * or the subtotal. Discounts, taxes and service charges are spread across
 * categories in proportion to their line totals using integer allocation, so
 * category amounts always add up exactly to the final total.
 */
import { allocateProportionally, sum, type Minor } from './money';
import type { Allocation, ReceiptExtraction } from './types';

export interface ReceiptValidation {
  ok: boolean;
  /** The amount to record. */
  total: Minor | null;
  lineSum: Minor;
  computedTotal: Minor;
  issues: string[];
}

/** Allowed rounding drift between computed and printed totals (in minor units). */
export const RECEIPT_TOLERANCE = 1;

export function validateReceipt(r: ReceiptExtraction): ReceiptValidation {
  const issues: string[] = [];
  const lineSum = sum(r.lines.map((l) => l.lineTotal));
  for (const l of r.lines) {
    if (l.quantity > 0 && Math.abs(l.unitPrice * l.quantity - l.lineTotal) > RECEIPT_TOLERANCE) {
      issues.push(`Line "${l.description}" quantity × price does not match its total`);
    }
  }
  if (r.subtotal !== undefined && Math.abs(r.subtotal - lineSum) > RECEIPT_TOLERANCE) {
    issues.push('Line items do not add up to the subtotal');
  }
  const base = r.subtotal ?? lineSum;
  const computedTotal = base - r.discounts + (r.taxIncluded ? 0 : r.taxes) + r.serviceCharges;
  let total: Minor | null = r.total ?? null;
  if (total === null) {
    issues.push('No final total found');
  } else {
    if (Math.abs(total - computedTotal) > RECEIPT_TOLERANCE) {
      issues.push('The printed total does not match the items, discounts, taxes and charges');
    }
    if (r.cashTendered !== undefined && total === r.cashTendered && r.change !== undefined && r.change > 0) {
      issues.push('The total looks like the cash tendered, not the amount paid');
      total = r.cashTendered - r.change;
    }
  }
  if (total !== null && total <= 0) issues.push('Total must be greater than zero');
  return { ok: issues.length === 0, total, lineSum, computedTotal, issues };
}

/**
 * Builds category allocations for a receipt. Lines without a category go to
 * `fallbackCategoryId`. The result always sums exactly to `total`.
 */
export function allocateReceipt(r: ReceiptExtraction, total: Minor, fallbackCategoryId: string): Allocation[] {
  const byCat = new Map<string, Minor>();
  for (const l of r.lines) {
    const cat = l.categoryId ?? fallbackCategoryId;
    byCat.set(cat, (byCat.get(cat) ?? 0) + l.lineTotal);
  }
  if (byCat.size === 0) return [{ categoryId: fallbackCategoryId, amount: total }];
  const cats = [...byCat.keys()];
  const weights = cats.map((c) => Math.max(0, byCat.get(c) ?? 0));
  const parts = allocateProportionally(total, weights);
  return cats.map((categoryId, i) => ({ categoryId, amount: parts[i] ?? 0 }));
}

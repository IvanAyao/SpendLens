/**
 * Deterministic reports. Every figure is an aggregation of recorded
 * transactions; nothing is estimated or invented. Category totals always
 * reconcile with total spending.
 */
import { addMonths, monthEnd, monthStart, type ISODate, type MonthKey } from './dates';
import { incomeAmount, spendingAllocations, spendingAmount, transactionsInRange } from './ledger';
import { sum, type Minor } from './money';
import type { Category, Transaction } from './types';

export interface PeriodReport {
  start: ISODate;
  end: ISODate;
  income: Minor;
  spending: Minor;
  netCashFlow: Minor;
  savingsContributions: Minor;
  debtPayments: Minor;
  byCategory: { categoryId: string; amount: Minor }[];
  byMerchant: { merchant: string; amount: Minor; count: number }[];
  daily: { date: ISODate; amount: Minor }[];
  estimatedSpending: Minor;
  confirmedSpending: Minor;
  transactionCount: number;
  /** Savings contributions / income, null without income. */
  savingsRate: number | null;
}

export function buildReport(transactions: readonly Transaction[], start: ISODate, end: ISODate): PeriodReport {
  const txs = transactionsInRange(transactions, start, end);
  const cat = new Map<string, Minor>();
  const merch = new Map<string, { amount: Minor; count: number }>();
  const day = new Map<ISODate, Minor>();
  let estimated = 0;
  let confirmed = 0;
  for (const t of txs) {
    const s = spendingAmount(t);
    for (const a of spendingAllocations(t)) cat.set(a.categoryId, (cat.get(a.categoryId) ?? 0) + a.amount);
    if (s !== 0) {
      const m = t.merchant?.trim() || 'Unspecified';
      const cur = merch.get(m) ?? { amount: 0, count: 0 };
      merch.set(m, { amount: cur.amount + s, count: cur.count + (t.type === 'refund' ? 0 : 1) });
      day.set(t.date, (day.get(t.date) ?? 0) + s);
      if (t.status === 'estimated') estimated += s;
      else confirmed += s;
    }
  }
  const income = sum(txs.map(incomeAmount));
  const spending = sum(txs.map(spendingAmount));
  const savingsContributions = sum(txs.filter((t) => t.type === 'savings_contribution').map((t) => t.amount));
  const debtPayments = sum(txs.filter((t) => t.type === 'debt_principal').map((t) => t.amount));
  return {
    start,
    end,
    income,
    spending,
    netCashFlow: income - spending,
    savingsContributions,
    debtPayments,
    byCategory: [...cat.entries()]
      .map(([categoryId, amount]) => ({ categoryId, amount }))
      .sort((a, b) => b.amount - a.amount),
    byMerchant: [...merch.entries()]
      .map(([merchant, v]) => ({ merchant, ...v }))
      .sort((a, b) => b.amount - a.amount),
    daily: [...day.entries()].map(([date, amount]) => ({ date, amount })).sort((a, b) => (a.date < b.date ? -1 : 1)),
    estimatedSpending: estimated,
    confirmedSpending: confirmed,
    transactionCount: txs.length,
    savingsRate: income > 0 ? savingsContributions / income : null,
  };
}

export const monthReport = (transactions: readonly Transaction[], month: MonthKey) =>
  buildReport(transactions, monthStart(month), monthEnd(month));

export interface Insight {
  id: string;
  text: string;
  /** Marks projections so the UI can label them. */
  isProjection: boolean;
}

/** Minimum transactions in the previous month before we compare months. */
export const MIN_HISTORY_FOR_COMPARISON = 3;

/**
 * Generates insight sentences from verified aggregates only. Comparisons are
 * skipped when the previous month has too little data.
 */
export function monthlyInsights(
  transactions: readonly Transaction[],
  categories: readonly Category[],
  month: MonthKey,
  today: ISODate,
  formatter: (m: Minor) => string,
): Insight[] {
  const cur = monthReport(transactions, month);
  const prevMonth = addMonths(month, -1);
  const prevTx = transactionsInRange(transactions, monthStart(prevMonth), monthEnd(prevMonth));
  const prev = monthReport(transactions, prevMonth);
  const name = (id: string) => categories.find((c) => c.id === id)?.name ?? 'Other';
  const out: Insight[] = [];

  const top = cur.byCategory[0];
  if (top && top.amount > 0) {
    out.push({ id: 'top-category', text: `Most of your spending this month went to ${name(top.categoryId)} (${formatter(top.amount)}).`, isProjection: false });
  }
  if (prevTx.length >= MIN_HISTORY_FOR_COMPARISON) {
    for (const c of cur.byCategory.slice(0, 5)) {
      const before = prev.byCategory.find((p) => p.categoryId === c.categoryId)?.amount ?? 0;
      if (before > 0 && c.amount > before) {
        const pct = Math.round(((c.amount - before) * 100) / before);
        if (pct >= 20) {
          out.push({ id: `up-${c.categoryId}`, text: `You spent ${pct}% more on ${name(c.categoryId)} than last month.`, isProjection: false });
        }
      }
    }
  }
  const counts = new Map<string, number>();
  for (const t of transactionsInRange(transactions, cur.start, cur.end)) {
    if (t.type !== 'expense') continue;
    for (const a of t.allocations) counts.set(a.categoryId, (counts.get(a.categoryId) ?? 0) + 1);
  }
  const frequent = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (frequent && frequent[1] >= 5) {
    out.push({ id: 'frequent', text: `You've bought ${name(frequent[0])} ${frequent[1]} times this month.`, isProjection: false });
  }
  if (cur.estimatedSpending > 0) {
    out.push({ id: 'estimated', text: `${formatter(cur.estimatedSpending)} of this month's spending uses estimated prices.`, isProjection: false });
  }
  // Simple straight-line projection, clearly labelled.
  const elapsed = Number(today.slice(8, 10));
  const totalDays = Number(cur.end.slice(8, 10));
  if (today.startsWith(month) && elapsed >= 7 && cur.spending > 0) {
    const projected = Math.round((cur.spending * totalDays) / elapsed);
    out.push({ id: 'projection', text: `At your current pace, you may spend about ${formatter(projected)} this month.`, isProjection: true });
  }
  return out;
}

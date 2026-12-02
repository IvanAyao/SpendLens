/**
 * Expected income projection. Expected income is a plan, never cash: it is
 * reported separately from received income and never added to balances.
 */
import {
  addDays,
  clampDay,
  dayOfMonth,
  daysBetweenInclusive,
  inRange,
  monthEnd,
  monthKey,
  monthStart,
  type ISODate,
  type MonthKey,
} from './dates';
import { sum, type Minor } from './money';
import type { IncomeSource, Transaction } from './types';

export interface ExpectedIncome {
  sourceId: string;
  name: string;
  date: ISODate;
  amount: Minor;
  received: boolean;
  transactionId?: string;
}

/** Expected occurrence dates of an income source within a month. */
export function expectedDatesInMonth(source: IncomeSource, month: MonthKey): ISODate[] {
  if (!source.active) return [];
  const start = monthStart(month);
  const end = monthEnd(month);
  const anchor = source.anchorDate;
  switch (source.frequency) {
    case 'one_time':
      return inRange(anchor, start, end) ? [anchor] : [];
    case 'irregular':
      // No schedule: treat the configured amount as one expected sum for any month on/after the anchor.
      return monthKey(anchor) <= month ? [anchor > start ? anchor : end] : [];
    case 'monthly':
      return monthKey(anchor) <= month ? [clampDay(month, dayOfMonth(anchor))].filter((d) => d >= anchor) : [];
    case 'semi_monthly': {
      if (monthKey(anchor) > month) return [];
      const [a, b] = source.semiMonthlyDays ?? [15, 30];
      return [...new Set([clampDay(month, a), clampDay(month, b)])].filter((d) => d >= anchor).sort();
    }
    case 'weekly':
    case 'biweekly': {
      const step = source.frequency === 'weekly' ? 7 : 14;
      if (anchor > end) return [];
      let first = anchor;
      if (anchor < start) {
        const gap = daysBetweenInclusive(anchor, start) - 1;
        first = addDays(anchor, Math.ceil(gap / step) * step);
      }
      const out: ISODate[] = [];
      for (let d = first; d <= end; d = addDays(d, step)) out.push(d);
      return out;
    }
  }
}

/**
 * Expected income for the month, each occurrence marked received when an income
 * transaction from that source exists in the month (matched in date order).
 */
export function expectedIncomeForMonth(
  sources: readonly IncomeSource[],
  transactions: readonly Transaction[],
  month: MonthKey,
): ExpectedIncome[] {
  const start = monthStart(month);
  const end = monthEnd(month);
  const out: ExpectedIncome[] = [];
  for (const source of sources) {
    const received = transactions
      .filter((t) => t.type === 'income' && t.incomeSourceId === source.id && inRange(t.date, start, end))
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    expectedDatesInMonth(source, month).forEach((date, i) => {
      const match = received[i];
      out.push({
        sourceId: source.id,
        name: source.name,
        date,
        amount: source.amount,
        received: Boolean(match),
        transactionId: match?.id,
      });
    });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

export function plannedIncomeForMonth(sources: readonly IncomeSource[], month: MonthKey): Minor {
  return sum(sources.flatMap((s) => expectedDatesInMonth(s, month).map(() => s.amount)));
}

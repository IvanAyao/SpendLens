/**
 * Explanations of engine output. The deterministic explainer builds text
 * from computed numbers. `findUngroundedAmounts` is the guard used on any
 * AI-written explanation: every money figure in the text must be one of the
 * figures the engine produced, otherwise the text is rejected.
 */
import { formatMoney, parseMoney, type Minor } from './money';
import type { SafeToSpendResult } from './safeToSpend';

export function explainSafeToSpend(r: SafeToSpendResult, currency: string): string[] {
  const f = (m: Minor) => formatMoney(m, currency);
  const lines: string[] = [];
  for (const step of r.explanation) {
    const prefix = step.op === 'subtract' ? 'minus ' : step.op === 'add' ? 'plus ' : step.op === 'result' ? '= ' : '';
    lines.push(`${prefix}${step.label}: ${f(step.amount)}`);
  }
  if (r.basis === 'budget_estimate') lines.push('This is a budget-based estimate, not a bank balance.');
  if (r.basis === 'insufficient_data') lines.push('Add a budget or an account to see what you can spend.');
  return lines;
}

/** All amounts a given result is allowed to mention. */
export function groundedAmounts(r: SafeToSpendResult): Set<Minor> {
  const vals = [
    r.totalAccountFunds,
    r.remainingSpendingBudget,
    r.reservedBills,
    r.reservedDebt,
    r.reservedGoals,
    r.budgetDiscretionary,
    r.liquidityDiscretionary,
    r.discretionary,
    r.dailyAllowance,
    r.remainingToday,
    r.spentToday,
    r.weeklyLimit,
    r.remainingThisWeek,
    r.budget.actualSpending,
    r.budget.overallLimit,
    r.budget.plannedIncome,
    r.budget.receivedIncome,
    ...r.explanation.map((e) => e.amount),
  ];
  const s = new Set<Minor>();
  for (const v of vals) if (v !== null) s.add(Math.abs(v));
  return s;
}

const MONEY_RE = /(?:₱|PHP\s?|\$|USD\s?)\s?(-?[\d,]+(?:\.\d{1,2})?)/g;

/** Returns money figures in `text` that are not in `allowed`. Empty array = grounded. */
export function findUngroundedAmounts(text: string, allowed: Set<Minor>, currency = 'PHP'): string[] {
  const bad: string[] = [];
  for (const m of text.matchAll(MONEY_RE)) {
    const raw = m[1] ?? '';
    const value = parseMoney(raw, currency);
    if (value === null || !allowed.has(Math.abs(value))) bad.push(m[0]);
  }
  return bad;
}

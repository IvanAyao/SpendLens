/**
 * Safe-to-spend engine. Deterministic: the same state and date always give
 * the same numbers. AI never produces these figures; it may only explain them.
 *
 * Two independent views are computed:
 *  - Budget view: remaining spending budget − unpaid bills still due this period.
 *  - Liquidity view: eligible liquid balances − unpaid bills − unpaid debt
 *    payments − funds reserved for goals − planned savings not yet moved.
 * When both exist, discretionary funds = the smaller of the two. When no
 * accounts are configured, the budget view is used and labelled as an estimate.
 *
 * Double-count protection:
 *  - A paid bill is linked to its transaction, so it leaves `reservedBills`
 *    at the same moment its expense enters `actualSpending` and the balance.
 *  - A savings transfer reduces the eligible balance and the remaining planned
 *    savings by the same amount; it is never spending.
 *  - Goal reservations only count on eligible accounts (money already moved to
 *    a non-eligible savings account is excluded from funds once, not twice).
 */
import { outstandingThrough } from './commitments';
import { computeBudgetSummary, type BudgetSummary } from './budget';
import {
  daysBetweenInclusive,
  daysInMonth,
  inRange,
  monthEnd,
  monthKey,
  monthStart,
  weekRange,
  type ISODate,
} from './dates';
import { reservationsByAccount } from './goals';
import { accountClass, displayBalance, isLiquid, spendingAmount } from './ledger';
import { sum, type Minor } from './money';
import type { AllowanceMode, FinanceState, Transaction } from './types';

export type SafeToSpendBasis =
  | 'balances_and_budget'
  | 'budget_estimate'
  | 'balances_only'
  | 'insufficient_data';

export interface ExplanationStep {
  label: string;
  amount: Minor;
  op: 'start' | 'add' | 'subtract' | 'result' | 'info';
}

export interface SafeToSpendResult {
  today: ISODate;
  periodStart: ISODate;
  periodEnd: ISODate;
  basis: SafeToSpendBasis;
  hasAccounts: boolean;
  hasBudget: boolean;
  /** 1. Eligible liquid balances (null when no accounts). */
  totalAccountFunds: Minor | null;
  /** 2. Remaining overall spending budget (null when no budget). */
  remainingSpendingBudget: Minor | null;
  /** 3. Unpaid bills due by period end (incl. overdue). */
  reservedBills: Minor;
  /** 4. Unpaid debt payments due by period end. */
  reservedDebt: Minor;
  /** 5. Goal reservations on eligible accounts + planned savings not yet moved. */
  reservedGoals: Minor;
  budgetDiscretionary: Minor | null;
  liquidityDiscretionary: Minor | null;
  /** 6. Available discretionary funds. May be negative (overspent). */
  discretionary: Minor | null;
  /** 7. Recommended daily allowance and what's left of it today. */
  dailyAllowance: Minor | null;
  remainingToday: Minor | null;
  spentToday: Minor;
  remainingDays: number;
  allowanceMode: AllowanceMode;
  weeklyLimit: Minor | null;
  remainingThisWeek: Minor | null;
  budget: BudgetSummary;
  explanation: ExplanationStep[];
}

/** Spending that the daily allowance governs: excludes payments of scheduled bills. */
function discretionarySpend(tx: Transaction): Minor {
  return tx.billOccurrenceId ? 0 : spendingAmount(tx);
}

function spendIn(transactions: readonly Transaction[], start: ISODate, end: ISODate): Minor {
  return sum(transactions.filter((t) => inRange(t.date, start, end)).map(discretionarySpend));
}

export function computeSafeToSpend(state: FinanceState, today: ISODate): SafeToSpendResult {
  const month = monthKey(today);
  const periodStart = monthStart(month);
  const periodEnd = monthEnd(month);
  const budget = computeBudgetSummary(state, month);
  const plan = budget.plan;
  const hasBudget = Boolean(plan);

  // 1. Eligible liquid funds.
  const eligible = state.accounts.filter(
    (a) => !a.archived && a.includeInSpendingFunds && accountClass(a.type) === 'asset' && isLiquid(a.type),
  );
  const hasAccounts = eligible.length > 0;
  const balances = Object.fromEntries(eligible.map((a) => [a.id, displayBalance(a, state.transactions)]));
  const totalAccountFunds = hasAccounts ? sum(Object.values(balances)) : null;

  // 3/4. Outstanding commitments.
  const outstanding = outstandingThrough(state.billOccurrences, periodEnd);
  const reservedBills = sum(outstanding.filter((o) => o.kind === 'bill').map((o) => o.amount));
  const reservedDebt = sum(outstanding.filter((o) => o.kind === 'debt_payment').map((o) => o.amount));

  // 5. Goals: existing reservations on eligible accounts + planned savings not yet set aside.
  const reservations = reservationsByAccount(state.goals, state.goalContributions);
  const reservedOnEligible = sum(
    eligible.map((a) => Math.min(Math.max(0, balances[a.id] ?? 0), reservations[a.id] ?? 0)),
  );
  const savedThisMonth =
    sum(
      state.transactions
        .filter((t) => t.type === 'savings_contribution' && inRange(t.date, periodStart, periodEnd))
        .map((t) => t.amount),
    ) +
    sum(
      state.goalContributions
        .filter((c) => !c.transactionId && c.amount > 0 && inRange(c.date, periodStart, periodEnd))
        .map((c) => c.amount),
    );
  const plannedSavingsRemaining = plan ? Math.max(0, plan.savingsAllocation - savedThisMonth) : 0;
  const reservedGoals = hasAccounts ? reservedOnEligible + plannedSavingsRemaining : 0;

  // 2/6. Discretionary.
  const remainingSpendingBudget = hasBudget ? budget.remainingOverall : null;
  const budgetDiscretionary = remainingSpendingBudget === null ? null : remainingSpendingBudget - reservedBills;
  const liquidityDiscretionary =
    totalAccountFunds === null ? null : totalAccountFunds - reservedBills - reservedDebt - reservedGoals;

  let discretionary: Minor | null;
  let basis: SafeToSpendBasis;
  if (budgetDiscretionary !== null && liquidityDiscretionary !== null) {
    discretionary = Math.min(budgetDiscretionary, liquidityDiscretionary);
    basis = 'balances_and_budget';
  } else if (budgetDiscretionary !== null) {
    discretionary = budgetDiscretionary;
    basis = 'budget_estimate';
  } else if (liquidityDiscretionary !== null) {
    discretionary = liquidityDiscretionary;
    basis = 'balances_only';
  } else {
    discretionary = null;
    basis = 'insufficient_data';
  }

  // 7. Daily allowance.
  const remainingDays = daysBetweenInclusive(today, periodEnd);
  const spentToday = spendIn(state.transactions, today, today);
  let mode: AllowanceMode = plan?.allowanceMode ?? 'dynamic';
  let dailyAllowance: Minor | null = null;
  let remainingToday: Minor | null = null;
  if (discretionary !== null) {
    if (mode !== 'dynamic' && plan) {
      const monthBills = sum(
        state.billOccurrences
          .filter((o) => o.kind === 'bill' && o.status !== 'skipped' && inRange(o.dueDate, periodStart, periodEnd))
          .map((o) => o.amount),
      );
      const base = Math.floor(Math.max(0, plan.overallLimit + budget.rolloverIn - monthBills) / daysInMonth(month));
      dailyAllowance = base;
      if (mode === 'reset') {
        remainingToday = Math.min(base - spentToday, discretionary);
      } else {
        const elapsed = daysBetweenInclusive(periodStart, today);
        const spentToDate = spendIn(state.transactions, periodStart, today);
        remainingToday = Math.min(base * elapsed - spentToDate, discretionary);
      }
    } else {
      mode = 'dynamic';
      const startOfDay = discretionary + spentToday;
      dailyAllowance = Math.floor(Math.max(0, startOfDay) / remainingDays);
      remainingToday = dailyAllowance - spentToday;
    }
  }

  // Weekly limit (optional), measured on the calendar week.
  const weeklyLimit = plan?.weeklyLimit ?? null;
  let remainingThisWeek: Minor | null = null;
  if (weeklyLimit !== null) {
    const { start, end } = weekRange(today);
    remainingThisWeek = weeklyLimit - spendIn(state.transactions, start, end);
  }

  const explanation: ExplanationStep[] = [];
  if (totalAccountFunds !== null) {
    explanation.push({ label: 'Money in your spending accounts', amount: totalAccountFunds, op: 'start' });
    if (reservedBills) explanation.push({ label: 'Unpaid bills due this month', amount: reservedBills, op: 'subtract' });
    if (reservedDebt) explanation.push({ label: 'Unpaid debt payments due this month', amount: reservedDebt, op: 'subtract' });
    if (reservedGoals) explanation.push({ label: 'Set aside for your goals', amount: reservedGoals, op: 'subtract' });
    explanation.push({ label: 'Available from your accounts', amount: liquidityDiscretionary ?? 0, op: 'result' });
  }
  if (remainingSpendingBudget !== null) {
    explanation.push({ label: 'Left in your monthly spending budget', amount: remainingSpendingBudget, op: 'start' });
    if (reservedBills) explanation.push({ label: 'Unpaid bills still to come out of it', amount: reservedBills, op: 'subtract' });
    explanation.push({ label: 'Available in your budget', amount: budgetDiscretionary ?? 0, op: 'result' });
  }
  if (discretionary !== null && basis === 'balances_and_budget') {
    explanation.push({ label: 'We use the lower of the two', amount: discretionary, op: 'result' });
  }
  if (dailyAllowance !== null) {
    explanation.push({
      label: `Daily allowance over ${remainingDays} day${remainingDays === 1 ? '' : 's'} left`,
      amount: dailyAllowance,
      op: 'info',
    });
  }

  return {
    today,
    periodStart,
    periodEnd,
    basis,
    hasAccounts,
    hasBudget,
    totalAccountFunds,
    remainingSpendingBudget,
    reservedBills,
    reservedDebt,
    reservedGoals,
    budgetDiscretionary,
    liquidityDiscretionary,
    discretionary,
    dailyAllowance,
    remainingToday,
    spentToday,
    remainingDays,
    allowanceMode: mode,
    weeklyLimit,
    remainingThisWeek,
    budget,
    explanation,
  };
}

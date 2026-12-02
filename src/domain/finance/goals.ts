/**
 * Savings goals. A goal's saved amount is the sum of its contributions.
 * When a goal is linked to an account, its saved amount is *reserved* on that
 * account: reserved money is excluded from discretionary funds, and the total
 * reserved on an account can never exceed the account's balance, so the same
 * money cannot back two goals.
 */
import { addMonths, daysBetweenInclusive, monthKey, monthsBetween, type ISODate } from './dates';
import { sum, type Minor } from './money';
import type { Goal, GoalContribution } from './types';

export type GoalStatus = 'on_track' | 'ahead' | 'behind' | 'completed' | 'paused' | 'no_target_date';

export interface GoalProgress {
  goalId: string;
  saved: Minor;
  remaining: Minor;
  percent: number;
  requiredMonthly: Minor | null;
  requiredWeekly: Minor | null;
  estimatedCompletion: string | null; // YYYY-MM
  expectedByNow: Minor | null;
  status: GoalStatus;
}

export function savedAmount(goalId: string, contributions: readonly GoalContribution[]): Minor {
  return sum(contributions.filter((c) => c.goalId === goalId).map((c) => c.amount));
}

const ceilDiv = (a: number, b: number) => Math.ceil(a / b);

export function goalProgress(goal: Goal, contributions: readonly GoalContribution[], today: ISODate): GoalProgress {
  const saved = savedAmount(goal.id, contributions);
  const remaining = Math.max(0, goal.targetAmount - saved);
  const percent = goal.targetAmount > 0 ? Math.min(1, saved / goal.targetAmount) : 0;

  let requiredMonthly: Minor | null = null;
  let requiredWeekly: Minor | null = null;
  let expectedByNow: Minor | null = null;
  if (goal.targetDate && remaining > 0) {
    const daysLeft = Math.max(1, daysBetweenInclusive(today, goal.targetDate));
    const monthsLeft = Math.max(1, monthsBetween(monthKey(today), monthKey(goal.targetDate)));
    requiredMonthly = ceilDiv(remaining, monthsLeft);
    requiredWeekly = ceilDiv(remaining, Math.max(1, ceilDiv(daysLeft, 7)));
  }
  if (goal.targetDate) {
    const total = daysBetweenInclusive(goal.startDate, goal.targetDate);
    const elapsed = Math.min(total, Math.max(0, daysBetweenInclusive(goal.startDate, today)));
    expectedByNow = total > 0 ? Math.floor((goal.targetAmount * elapsed) / total) : goal.targetAmount;
  }

  let estimatedCompletion: string | null = null;
  if (remaining === 0) estimatedCompletion = monthKey(today);
  else if (goal.plannedMonthlyContribution && goal.plannedMonthlyContribution > 0) {
    estimatedCompletion = addMonths(monthKey(today), ceilDiv(remaining, goal.plannedMonthlyContribution));
  }

  let status: GoalStatus;
  if (saved >= goal.targetAmount || goal.lifecycle === 'completed') status = 'completed';
  else if (goal.lifecycle === 'paused') status = 'paused';
  else if (expectedByNow === null) status = 'no_target_date';
  else if (saved >= expectedByNow + Math.floor(goal.targetAmount / 10)) status = 'ahead';
  else if (saved >= expectedByNow) status = 'on_track';
  else status = 'behind';

  return {
    goalId: goal.id,
    saved,
    remaining,
    percent,
    requiredMonthly,
    requiredWeekly,
    estimatedCompletion,
    expectedByNow,
    status,
  };
}

/** Funds reserved per account by goals linked to it (active + paused goals keep their reservation). */
export function reservationsByAccount(
  goals: readonly Goal[],
  contributions: readonly GoalContribution[],
): Record<string, Minor> {
  const out: Record<string, Minor> = {};
  for (const g of goals) {
    if (!g.accountId || g.lifecycle === 'archived') continue;
    out[g.accountId] = (out[g.accountId] ?? 0) + Math.max(0, savedAmount(g.id, contributions));
  }
  return out;
}

export class GoalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoalError';
  }
}

/**
 * Checks a proposed contribution (or withdrawal) is allowed:
 *  - withdrawals cannot exceed what the goal holds;
 *  - reservations on the linked account cannot exceed the account's balance.
 */
export function validateContribution(
  goal: Goal,
  amount: Minor,
  goals: readonly Goal[],
  contributions: readonly GoalContribution[],
  accountBalances: Record<string, Minor>,
): void {
  if (!Number.isSafeInteger(amount) || amount === 0) throw new GoalError('Enter an amount');
  const saved = savedAmount(goal.id, contributions);
  if (saved + amount < 0) throw new GoalError('You cannot withdraw more than this goal holds');
  if (amount > 0 && goal.accountId) {
    const reserved = reservationsByAccount(goals, contributions)[goal.accountId] ?? 0;
    const balance = accountBalances[goal.accountId] ?? 0;
    if (reserved + amount > balance) {
      throw new GoalError(
        'Those funds are already set aside for other goals. Add money to the account or choose a smaller amount.',
      );
    }
  }
}

/**
 * Pre-purchase affordability. Pure and read-only: an assessment never creates
 * a transaction or changes a balance. It projects the purchase against every
 * applicable limit and reports the most restrictive status.
 */
import { displayBalance, isUntracked } from './ledger';
import { reservationsByAccount } from './goals';
import { multiply, type Minor } from './money';
import type { SafeToSpendResult } from './safeToSpend';
import type { FinanceState } from './types';

export type AffordabilityStatus = 'green' | 'amber' | 'red' | 'gray';

export type CheckKey = 'daily' | 'weekly' | 'monthly' | 'category' | 'discretionary' | 'account';

export interface AffordabilityCheck {
  key: CheckKey;
  label: string;
  /** Phrase used in sentences: "This would go over {phrase}." */
  phrase: string;
  /** Amount available under this limit before the purchase. */
  before: Minor;
  /** Amount available after the purchase (negative = over). */
  after: Minor;
  /** The full size of the limit, used for the approaching-threshold rule. */
  capacity: Minor;
  status: Exclude<AffordabilityStatus, 'gray'>;
  /** True if the high end of the price range would turn this red. */
  rangeCrosses: boolean;
}

export interface AffordabilityInput {
  unitPrice: Minor;
  quantity: number;
  categoryId: string;
  priceRange?: { low: Minor; high: Minor };
  accountId?: string;
}

export interface AffordabilityResult {
  total: Minor;
  status: AffordabilityStatus;
  checks: AffordabilityCheck[];
  /** Checks that drive the overall status. */
  triggers: AffordabilityCheck[];
  uncertain: boolean;
  /** True when we could not verify account liquidity. */
  liquidityUnknown: boolean;
  isBudgetEstimate: boolean;
  messages: string[];
}

/** Used share at or above which a limit is "approaching" (amber). */
export const AMBER_THRESHOLD_PERCENT = 80;

function statusFor(after: Minor, capacity: Minor): Exclude<AffordabilityStatus, 'gray'> {
  if (after < 0) return 'red';
  // amber when at least 80% of the capacity would be used: after <= 20% of capacity
  if (capacity <= 0 || after * 100 <= capacity * (100 - AMBER_THRESHOLD_PERCENT)) return 'amber';
  return 'green';
}

const RANK: Record<AffordabilityStatus, number> = { gray: 0, green: 1, amber: 2, red: 3 };

export function assessAffordability(
  input: AffordabilityInput,
  sts: SafeToSpendResult,
  state: Pick<FinanceState, 'accounts' | 'transactions' | 'goals' | 'goalContributions'>,
): AffordabilityResult {
  const total = multiply(input.unitPrice, input.quantity);
  const high = input.priceRange ? multiply(Math.max(input.priceRange.high, input.unitPrice), input.quantity) : total;
  const checks: AffordabilityCheck[] = [];

  const add = (key: CheckKey, label: string, phrase: string, before: Minor, capacity: Minor) => {
    const after = before - total;
    checks.push({
      key,
      label,
      phrase,
      before,
      after,
      capacity,
      status: statusFor(after, capacity),
      rangeCrosses: after >= 0 && before - high < 0,
    });
  };

  if (sts.remainingToday !== null && sts.dailyAllowance !== null) {
    add('daily', "Today's allowance", "today's allowance", sts.remainingToday, sts.dailyAllowance);
  }
  if (sts.remainingThisWeek !== null && sts.weeklyLimit !== null) {
    add('weekly', 'Weekly allowance', 'your weekly allowance', sts.remainingThisWeek, sts.weeklyLimit);
  }
  if (sts.hasBudget) {
    add('monthly', 'Monthly budget', 'your monthly budget', sts.budget.remainingOverall, sts.budget.overallLimit + sts.budget.rolloverIn);
    const line = sts.budget.categories.find((c) => c.categoryId === input.categoryId);
    if (line && line.limit !== null && line.remaining !== null) {
      add('category', `${line.name} budget`, `your ${line.name.toLowerCase()} budget`, line.remaining, line.limit);
    }
  }
  if (sts.discretionary !== null) {
    add('discretionary', 'Available to spend freely', 'what you have available to spend freely', sts.discretionary, Math.max(sts.discretionary, 1));
  }

  let liquidityUnknown = true;
  const account = input.accountId ? state.accounts.find((a) => a.id === input.accountId) : undefined;
  if (account && !isUntracked(account)) {
    const reserved = reservationsByAccount(state.goals, state.goalContributions)[account.id] ?? 0;
    const bal = displayBalance(account, state.transactions);
    if (account.type === 'credit_card') {
      // Card spending is liquidity-neutral today; it becomes debt. No liquidity check.
      liquidityUnknown = false;
    } else {
      const available = bal - reserved;
      add('account', `${account.name} balance`, `the money in ${account.name} (after goal savings)`, available, Math.max(available, 1));
      liquidityUnknown = false;
    }
  }

  let status: AffordabilityStatus = 'gray';
  for (const c of checks) if (RANK[c.status] > RANK[status]) status = c.status;
  const triggers = status === 'gray' || status === 'green' ? [] : checks.filter((c) => c.status === status);
  const uncertain = checks.some((c) => c.rangeCrosses);

  const messages: string[] = [];
  if (status === 'gray') {
    messages.push('Add a budget or an account balance so we can check this purchase.');
  }
  for (const t of triggers) {
    messages.push(
      t.status === 'red' ? `This would go over ${t.phrase}.` : `This would use most of ${t.phrase}.`,
    );
  }
  if (uncertain) messages.push('The price is an estimate. At the top of its range, it would go over a limit.');
  if (liquidityUnknown && status !== 'gray') {
    messages.push("We can't confirm your account has enough cash for this, because its balance isn't tracked.");
  }
  if (sts.basis === 'budget_estimate') {
    messages.push('Based on your budget, not on account balances.');
  }

  return {
    total,
    status,
    checks,
    triggers,
    uncertain,
    liquidityUnknown,
    isBudgetEstimate: sts.basis === 'budget_estimate',
    messages,
  };
}

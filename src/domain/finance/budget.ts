/**
 * Monthly budget calculations. Budgets are plans; nothing here changes
 * transactions. Nested categories roll up child spending into the parent for
 * display, but overall spending counts each allocation exactly once.
 */
import { addMonths, monthEnd, monthStart, type MonthKey } from './dates';
import { plannedIncomeForMonth } from './income';
import { spendingByCategory, totalIncome, totalSpending } from './ledger';
import { ratio, sum, type Minor } from './money';
import type { BudgetPlan, Category, FinanceState, ID } from './types';

/** Budgets recur: a month without its own plan uses the most recent earlier plan. */
export function planForMonth(budgets: readonly BudgetPlan[], month: MonthKey): BudgetPlan | undefined {
  const exact = budgets.find((b) => b.month === month);
  if (exact) return exact;
  const earlier = budgets.filter((b) => b.month < month).sort((a, b) => (a.month < b.month ? 1 : -1));
  const base = earlier[0];
  return base ? { ...base, month } : undefined;
}

export function childrenOf(categories: readonly Category[], parentId: ID): Category[] {
  return categories.filter((c) => c.parentId === parentId);
}

/** IDs of a category and all its descendants. Cycles are ignored safely. */
export function descendantIds(categories: readonly Category[], id: ID): ID[] {
  const out: ID[] = [];
  const stack = [id];
  const seen = new Set<ID>();
  while (stack.length) {
    const cur = stack.pop() as ID;
    if (seen.has(cur)) continue;
    seen.add(cur);
    out.push(cur);
    for (const c of childrenOf(categories, cur)) stack.push(c.id);
  }
  return out;
}

export interface CategoryBudgetLine {
  categoryId: ID;
  name: string;
  icon: string;
  parentId?: ID;
  limit: Minor | null;
  /** Spending recorded directly on this category. */
  ownSpent: Minor;
  /** Own + all descendants (for display only; never summed into totals). */
  spent: Minor;
  remaining: Minor | null;
  usage: number | null;
}

export type BudgetWarning =
  | { code: 'allocations_exceed_income'; amount: Minor }
  | { code: 'categories_exceed_overall'; amount: Minor }
  | { code: 'children_exceed_parent'; categoryId: ID; amount: Minor }
  | { code: 'no_budget' };

export interface BudgetSummary {
  month: MonthKey;
  plan?: BudgetPlan;
  plannedIncome: Minor;
  receivedIncome: Minor;
  /** Spending + savings + debt + emergency allocations from the plan. */
  plannedAllocations: Minor;
  unallocatedIncome: Minor;
  reservedSavings: Minor;
  actualSpending: Minor;
  rolloverIn: Minor;
  overallLimit: Minor;
  remainingOverall: Minor;
  overallUsage: number | null;
  categories: CategoryBudgetLine[];
  warnings: BudgetWarning[];
}

function remainingForMonth(state: Pick<FinanceState, 'budgets' | 'transactions'>, month: MonthKey, depth: number): Minor {
  const plan = planForMonth(state.budgets, month);
  if (!plan) return 0;
  const spent = totalSpending(state.transactions, monthStart(month), monthEnd(month));
  const carry = plan.rollover && depth > 0 ? remainingForMonth(state, addMonths(month, -1), depth - 1) : 0;
  return plan.overallLimit + carry - spent;
}

export function computeBudgetSummary(
  state: Pick<FinanceState, 'budgets' | 'transactions' | 'categories' | 'incomeSources'>,
  month: MonthKey,
): BudgetSummary {
  const plan = planForMonth(state.budgets, month);
  const start = monthStart(month);
  const end = monthEnd(month);
  const plannedIncome = plannedIncomeForMonth(state.incomeSources, month);
  const receivedIncome = totalIncome(state.transactions, start, end);
  const actualSpending = totalSpending(state.transactions, start, end);
  const byCat = spendingByCategory(state.transactions, start, end);
  const warnings: BudgetWarning[] = [];

  // Rollover carries only the previous months' remaining (bounded depth, deterministic).
  const rolloverIn =
    plan?.rollover && planForMonth(state.budgets, addMonths(month, -1))
      ? remainingForMonth(state, addMonths(month, -1), 11)
      : 0;
  const overallLimit = plan?.overallLimit ?? 0;
  const plannedAllocations = plan
    ? sum([plan.overallLimit, plan.savingsAllocation, plan.debtAllocation, plan.emergencyReserve])
    : 0;

  if (!plan) warnings.push({ code: 'no_budget' });
  if (plan && plannedIncome > 0 && plannedAllocations > plannedIncome) {
    warnings.push({ code: 'allocations_exceed_income', amount: plannedAllocations - plannedIncome });
  }

  const active = state.categories.filter((c) => !c.archived);
  const categories: CategoryBudgetLine[] = active.map((c) => {
    const ids = descendantIds(active, c.id);
    const spent = sum(ids.map((id) => byCat[id] ?? 0));
    const limit = plan?.categoryLimits[c.id] ?? null;
    return {
      categoryId: c.id,
      name: c.name,
      icon: c.icon,
      parentId: c.parentId,
      limit,
      ownSpent: byCat[c.id] ?? 0,
      spent,
      remaining: limit === null ? null : limit - spent,
      usage: limit === null ? null : ratio(spent, limit),
    };
  });

  if (plan) {
    const topLevelLimits = sum(
      active.filter((c) => !c.parentId).map((c) => plan.categoryLimits[c.id] ?? 0),
    );
    if (topLevelLimits > plan.overallLimit) {
      warnings.push({ code: 'categories_exceed_overall', amount: topLevelLimits - plan.overallLimit });
    }
    for (const parent of active) {
      const parentLimit = plan.categoryLimits[parent.id];
      if (parentLimit === undefined) continue;
      const childLimits = sum(childrenOf(active, parent.id).map((c) => plan.categoryLimits[c.id] ?? 0));
      if (childLimits > parentLimit) {
        warnings.push({ code: 'children_exceed_parent', categoryId: parent.id, amount: childLimits - parentLimit });
      }
    }
  }

  const effectiveLimit = overallLimit + rolloverIn;
  return {
    month,
    plan,
    plannedIncome,
    receivedIncome,
    plannedAllocations,
    unallocatedIncome: plannedIncome - plannedAllocations,
    reservedSavings: plan ? plan.savingsAllocation + plan.emergencyReserve : 0,
    actualSpending,
    rolloverIn,
    overallLimit,
    remainingOverall: effectiveLimit - actualSpending,
    overallUsage: plan ? ratio(actualSpending, effectiveLimit) : null,
    categories,
    warnings,
  };
}

/** 50/30/20 template: needs / wants / savings split of planned income. Templates only suggest numbers. */
export function fiftyThirtyTwenty(plannedIncome: Minor): { needs: Minor; wants: Minor; savings: Minor } {
  const needs = Math.floor((plannedIncome * 50) / 100);
  const wants = Math.floor((plannedIncome * 30) / 100);
  return { needs, wants, savings: plannedIncome - needs - wants };
}

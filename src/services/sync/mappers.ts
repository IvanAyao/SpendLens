/**
 * Pure conversions between database rows and domain objects, and from domain
 * objects to RPC payloads. Money is checked to be a safe integer on the way in.
 */
import {
  assertMinor,
  type Account,
  type AccountType,
  type BillOccurrence,
  type BudgetPlan,
  type Category,
  type FinanceState,
  type Goal,
  type GoalContribution,
  type IncomeSource,
  type Minor,
  type NotificationEvent,
  type PriceSource,
  type PurchaseAssessment,
  type Receipt,
  type Transaction,
} from '@/domain/finance';

import type { Num, TransactionRow, WorkspaceSnapshot } from './rows';

/** bigint columns may arrive as strings; convert and verify. */
export function money(v: Num): Minor {
  const n = typeof v === 'string' ? Number(v) : v;
  assertMinor(n, 'amount from database');
  return n;
}
const opt = <T>(v: T | null): T | undefined => (v === null ? undefined : v);

export function transactionFromRow(
  t: TransactionRow,
  allocations: WorkspaceSnapshot['allocations'],
): Transaction {
  return {
    id: t.id,
    idempotencyKey: t.idempotency_key,
    type: t.type as Transaction['type'],
    amount: money(t.amount),
    currency: t.currency.trim(),
    accountId: t.account_id,
    toAccountId: opt(t.to_account_id),
    adjustmentDirection: opt(t.adjustment_direction) as Transaction['adjustmentDirection'],
    date: t.txn_date,
    createdAt: t.created_at,
    merchant: opt(t.merchant),
    productName: opt(t.product_name),
    allocations: allocations
      .filter((a) => a.transaction_id === t.id)
      .map((a) => ({
        categoryId: a.category_id,
        amount: money(a.amount),
        ...(a.label ? { label: a.label } : {}),
      })),
    priceSource: opt(t.price_source) as PriceSource | undefined,
    status: t.status as Transaction['status'],
    assessmentId: opt(t.assessment_id),
    receiptId: opt(t.receipt_id),
    billOccurrenceId: opt(t.bill_occurrence_id),
    goalId: opt(t.goal_id),
    incomeSourceId: opt(t.income_source_id),
    imageUri: opt(t.image_path),
    notes: opt(t.notes),
    tags: t.tags ?? [],
  };
}

export function snapshotToFinanceState(s: WorkspaceSnapshot): FinanceState {
  const limits = (month: string) =>
    Object.fromEntries(
      s.budgetLimits.filter((l) => l.month === month).map((l) => [l.category_id, money(l.amount)]),
    );
  return {
    workspace: {
      id: s.workspace.id,
      currency: s.workspace.currency.trim(),
      timeZone: s.workspace.time_zone,
      country: s.workspace.country,
    },
    accounts: s.accounts.map((a): Account => ({
      id: a.id,
      name: a.name,
      type: a.type as AccountType,
      currency: a.currency.trim(),
      openingBalance: money(a.opening_balance),
      institution: opt(a.institution),
      icon: opt(a.icon),
      color: opt(a.color),
      archived: a.archived,
      includeInNetWorth: a.include_in_net_worth,
      includeInSpendingFunds: a.include_in_spending_funds,
    })),
    categories: s.categories.map((c): Category => ({
      id: c.id,
      name: c.name,
      parentId: opt(c.parent_id),
      icon: c.icon,
      kind: c.kind as Category['kind'],
      archived: c.archived,
    })),
    transactions: s.transactions.map((t) => transactionFromRow(t, s.allocations)),
    incomeSources: s.incomeSources.map((i): IncomeSource => ({
      id: i.id,
      name: i.name,
      kind: i.kind as IncomeSource['kind'],
      amount: money(i.amount),
      currency: i.currency.trim(),
      frequency: i.frequency as IncomeSource['frequency'],
      anchorDate: i.anchor_date,
      semiMonthlyDays: i.semi_monthly_days
        ? [i.semi_monthly_days[0] ?? 15, i.semi_monthly_days[1] ?? 30]
        : undefined,
      accountId: opt(i.account_id),
      active: i.active,
      notes: opt(i.notes),
    })),
    budgets: s.budgetPlans.map((b): BudgetPlan => ({
      month: b.month,
      method: b.method as BudgetPlan['method'],
      overallLimit: money(b.overall_limit),
      categoryLimits: limits(b.month),
      savingsAllocation: money(b.savings_allocation),
      debtAllocation: money(b.debt_allocation),
      emergencyReserve: money(b.emergency_reserve),
      weeklyLimit: b.weekly_limit === null ? undefined : money(b.weekly_limit),
      rollover: b.rollover,
      allowanceMode: b.allowance_mode as BudgetPlan['allowanceMode'],
    })),
    billOccurrences: s.billOccurrences.map((o): BillOccurrence => ({
      id: o.id,
      billId: o.bill_id,
      name: o.name,
      kind: o.kind as BillOccurrence['kind'],
      amount: money(o.amount),
      dueDate: o.due_date,
      categoryId: opt(o.category_id),
      accountId: opt(o.account_id),
      status: o.status as BillOccurrence['status'],
      transactionId: opt(o.transaction_id),
    })),
    goals: s.goals.map((g): Goal => ({
      id: g.id,
      name: g.name,
      targetAmount: money(g.target_amount),
      targetDate: opt(g.target_date),
      startDate: g.start_date,
      priority: g.priority,
      accountId: opt(g.account_id),
      plannedMonthlyContribution:
        g.planned_monthly_contribution === null ? undefined : money(g.planned_monthly_contribution),
      icon: g.icon,
      notes: opt(g.notes),
      lifecycle: g.lifecycle as Goal['lifecycle'],
    })),
    goalContributions: s.goalContributions.map((c): GoalContribution => ({
      id: c.id,
      goalId: c.goal_id,
      amount: money(c.amount),
      date: c.contribution_date,
      transactionId: opt(c.transaction_id),
    })),
    assessments: s.assessments.map((a): PurchaseAssessment => ({
      id: a.id,
      createdAt: a.created_at,
      productName: a.product_name,
      brand: opt(a.brand),
      merchant: opt(a.merchant),
      categoryId: a.category_id,
      unitPrice: money(a.unit_price),
      quantity: a.quantity,
      priceRange:
        a.price_low !== null && a.price_high !== null
          ? { low: money(a.price_low), high: money(a.price_high) }
          : undefined,
      priceSource: a.price_source as PriceSource,
      imageUri: opt(a.image_path),
      isMock: a.is_mock,
      outcome: a.outcome as PurchaseAssessment['outcome'],
      convertedTransactionId: opt(a.converted_transaction_id),
    })),
    receipts: s.receipts.map((r): Receipt => ({
      id: r.id,
      transactionId: opt(r.transaction_id),
      reference: opt(r.reference),
      imageHash: opt(r.image_hash),
      merchant: opt(r.merchant),
      date: opt(r.receipt_date),
      total: money(r.total),
      isMock: r.is_mock,
      autoLogged: r.auto_logged,
    })),
    notificationLog: s.notifications.map((n): NotificationEvent => ({
      key: n.dedupe_key,
      kind: n.kind as NotificationEvent['kind'],
      title: n.title,
      body: n.body,
      createdAt: n.created_at,
    })),
  };
}

/* ------------------------------- Payloads -------------------------------- */

const allocPayload = (t: Pick<Transaction, 'allocations'>) =>
  t.allocations.map((a) => ({
    category_id: a.categoryId,
    amount: a.amount,
    ...(a.label ? { label: a.label } : {}),
  }));

export function transactionPayload(workspaceId: string, t: Transaction) {
  return {
    id: t.id,
    workspace_id: workspaceId,
    idempotency_key: t.idempotencyKey,
    type: t.type,
    amount: t.amount,
    currency: t.currency,
    account_id: t.accountId,
    to_account_id: t.toAccountId ?? null,
    adjustment_direction: t.adjustmentDirection ?? null,
    txn_date: t.date,
    created_at: t.createdAt,
    merchant: t.merchant ?? null,
    product_name: t.productName ?? null,
    price_source: t.priceSource ?? null,
    status: t.status,
    assessment_id: t.assessmentId ?? null,
    receipt_id: t.receiptId ?? null,
    bill_occurrence_id: t.billOccurrenceId ?? null,
    goal_id: t.goalId ?? null,
    income_source_id: t.incomeSourceId ?? null,
    image_path: t.imageUri && !t.imageUri.startsWith('file:') ? t.imageUri : null,
    notes: t.notes ?? null,
    tags: t.tags,
    allocations: allocPayload(t),
  };
}

export function transactionPatchPayload(t: Transaction) {
  return {
    amount: t.amount,
    txn_date: t.date,
    merchant: t.merchant ?? null,
    product_name: t.productName ?? null,
    notes: t.notes ?? null,
    status: t.status,
    price_source: t.priceSource ?? null,
    allocations: allocPayload(t),
  };
}

export function accountRow(workspaceId: string, a: Account) {
  return {
    id: a.id,
    workspace_id: workspaceId,
    name: a.name,
    type: a.type,
    currency: a.currency,
    opening_balance: a.openingBalance,
    institution: a.institution ?? null,
    icon: a.icon ?? null,
    color: a.color ?? null,
    archived: a.archived,
    include_in_net_worth: a.includeInNetWorth,
    include_in_spending_funds: a.includeInSpendingFunds,
  };
}

export function incomeSourceRow(workspaceId: string, s: IncomeSource) {
  return {
    id: s.id,
    workspace_id: workspaceId,
    name: s.name,
    kind: s.kind,
    amount: s.amount,
    currency: s.currency,
    frequency: s.frequency,
    anchor_date: s.anchorDate,
    semi_monthly_days: s.semiMonthlyDays ?? null,
    account_id: s.accountId ?? null,
    active: s.active,
    notes: s.notes ?? null,
  };
}

export function goalRow(workspaceId: string, g: Goal) {
  return {
    id: g.id,
    workspace_id: workspaceId,
    name: g.name,
    target_amount: g.targetAmount,
    target_date: g.targetDate ?? null,
    start_date: g.startDate,
    priority: g.priority,
    account_id: g.accountId ?? null,
    planned_monthly_contribution: g.plannedMonthlyContribution ?? null,
    icon: g.icon,
    notes: g.notes ?? null,
    lifecycle: g.lifecycle,
  };
}

export function assessmentRow(workspaceId: string, a: PurchaseAssessment) {
  return {
    id: a.id,
    workspace_id: workspaceId,
    created_at: a.createdAt,
    product_name: a.productName,
    brand: a.brand ?? null,
    merchant: a.merchant ?? null,
    category_id: a.categoryId,
    unit_price: a.unitPrice,
    quantity: a.quantity,
    price_low: a.priceRange?.low ?? null,
    price_high: a.priceRange?.high ?? null,
    price_source: a.priceSource,
    image_path: null,
    is_mock: a.isMock,
    outcome: a.outcome === 'purchased' ? 'pending' : a.outcome,
  };
}

export function budgetPayload(workspaceId: string, b: BudgetPlan) {
  return {
    workspace_id: workspaceId,
    month: b.month,
    method: b.method,
    overall_limit: b.overallLimit,
    savings_allocation: b.savingsAllocation,
    debt_allocation: b.debtAllocation,
    emergency_reserve: b.emergencyReserve,
    weekly_limit: b.weeklyLimit ?? null,
    rollover: b.rollover,
    allowance_mode: b.allowanceMode,
    category_limits: b.categoryLimits,
  };
}

export function receiptPayload(workspaceId: string, r: Receipt) {
  return {
    id: r.id,
    workspace_id: workspaceId,
    reference: r.reference ?? null,
    image_hash: r.imageHash ?? null,
    merchant: r.merchant ?? null,
    receipt_date: r.date ?? null,
    total: r.total,
    is_mock: r.isMock,
    auto_logged: r.autoLogged,
  };
}

/** Everything onboarding produced, for `bootstrap_workspace`. */
export function bootstrapPayload(
  state: FinanceState,
  profile: { displayName: string; path: string },
) {
  const budget = state.budgets[0];
  return {
    workspace_id: state.workspace.id,
    currency: state.workspace.currency,
    time_zone: state.workspace.timeZone,
    country: state.workspace.country,
    display_name: profile.displayName,
    onboarding_path: profile.path,
    categories: state.categories.map((c) => ({
      id: c.id,
      name: c.name,
      parent_id: c.parentId ?? null,
      icon: c.icon,
      kind: c.kind,
    })),
    accounts: state.accounts.map((a) => accountRow(state.workspace.id, a)),
    income_sources: state.incomeSources.map((s) => incomeSourceRow(state.workspace.id, s)),
    goals: state.goals.map((g) => goalRow(state.workspace.id, g)),
    budget: budget ? budgetPayload(state.workspace.id, budget) : null,
  };
}

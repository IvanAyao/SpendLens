/**
 * Outbox operations. Each local command that changes financial data records
 * one operation; the sync engine sends them to Supabase in order. Every
 * operation is safe to send twice (ids and idempotency keys are client-made),
 * so a retry after a dropped connection never duplicates anything.
 */
import type {
  Account,
  BudgetPlan,
  FinanceState,
  Goal,
  IncomeSource,
  NotificationEvent,
  PurchaseAssessment,
  Receipt,
  Transaction,
} from '@/domain/finance';

import {
  accountRow,
  assessmentRow,
  bootstrapPayload,
  budgetPayload,
  goalRow,
  incomeSourceRow,
  receiptPayload,
  transactionPatchPayload,
  transactionPayload,
} from './mappers';

export type SyncOp =
  | { kind: 'bootstrap'; state: FinanceState; profile: { displayName: string; path: string } }
  | { kind: 'createTransaction'; tx: Transaction }
  | { kind: 'updateTransaction'; tx: Transaction }
  | { kind: 'deleteTransaction'; id: string }
  | { kind: 'upsertAssessment'; assessment: PurchaseAssessment }
  | {
      kind: 'confirmAssessment';
      assessmentId: string;
      accountId: string;
      date: string;
      transactionId: string;
    }
  | { kind: 'recordReceipt'; receipt: Receipt; tx: Transaction }
  | { kind: 'applyReceipt'; receipt: Receipt; tx: Transaction }
  | { kind: 'saveBudget'; plan: BudgetPlan }
  | { kind: 'upsertIncomeSource'; source: IncomeSource }
  | { kind: 'upsertGoal'; goal: Goal }
  | { kind: 'goalContribution'; id: string; goalId: string; amount: number; date: string }
  | {
      kind: 'payBill';
      occurrenceId: string;
      accountId: string;
      date: string;
      amount: number;
      transactionId: string;
    }
  | { kind: 'upsertAccount'; account: Account }
  | { kind: 'logNotifications'; events: NotificationEvent[] }
  | { kind: 'savePreferences'; prefs: PreferencesPayload };

export interface PreferencesPayload {
  auto_log_receipts: boolean;
  auto_log_estimated_products: boolean;
  ai_processing_consent: boolean;
  delete_images_after_analysis: boolean;
}

/** One network call: a Postgres function, or an upsert into a table the user may edit. */
export type RemoteCall =
  | { kind: 'rpc'; fn: string; args: Record<string, unknown> }
  | {
      kind: 'upsert';
      table: string;
      rows: Record<string, unknown>[];
      onConflict: string;
      withUserId?: boolean;
    };

export function toRemoteCall(op: SyncOp, workspaceId: string): RemoteCall {
  switch (op.kind) {
    case 'bootstrap':
      return {
        kind: 'rpc',
        fn: 'bootstrap_workspace',
        args: { p: bootstrapPayload(op.state, op.profile) },
      };
    case 'createTransaction':
      return {
        kind: 'rpc',
        fn: 'create_transaction',
        args: { p: transactionPayload(workspaceId, op.tx) },
      };
    case 'updateTransaction':
      return {
        kind: 'rpc',
        fn: 'update_transaction',
        args: { p_id: op.tx.id, p: transactionPatchPayload(op.tx) },
      };
    case 'deleteTransaction':
      return { kind: 'rpc', fn: 'delete_transaction', args: { p_id: op.id } };
    case 'upsertAssessment':
      return {
        kind: 'upsert',
        table: 'purchase_assessments',
        rows: [assessmentRow(workspaceId, op.assessment)],
        onConflict: 'id',
      };
    case 'confirmAssessment':
      return {
        kind: 'rpc',
        fn: 'confirm_assessment_purchase',
        args: {
          p_assessment_id: op.assessmentId,
          p_account_id: op.accountId,
          p_date: op.date,
          p_transaction_id: op.transactionId,
        },
      };
    case 'recordReceipt':
      return {
        kind: 'rpc',
        fn: 'record_receipt',
        args: {
          p_receipt: receiptPayload(workspaceId, op.receipt),
          p_transaction: transactionPayload(workspaceId, op.tx),
        },
      };
    case 'applyReceipt':
      return {
        kind: 'rpc',
        fn: 'apply_receipt_to_estimate',
        args: {
          p_transaction_id: op.tx.id,
          p_receipt: receiptPayload(workspaceId, op.receipt),
          p_allocations: transactionPatchPayload(op.tx).allocations,
        },
      };
    case 'saveBudget':
      return {
        kind: 'rpc',
        fn: 'save_budget_plan',
        args: { p: budgetPayload(workspaceId, op.plan) },
      };
    case 'upsertIncomeSource':
      return {
        kind: 'upsert',
        table: 'income_sources',
        rows: [incomeSourceRow(workspaceId, op.source)],
        onConflict: 'id',
      };
    case 'upsertGoal':
      return {
        kind: 'upsert',
        table: 'financial_goals',
        rows: [goalRow(workspaceId, op.goal)],
        onConflict: 'id',
      };
    case 'goalContribution':
      return {
        kind: 'rpc',
        fn: 'add_goal_contribution',
        args: { p_goal_id: op.goalId, p_amount: op.amount, p_date: op.date, p_id: op.id },
      };
    case 'payBill':
      return {
        kind: 'rpc',
        fn: 'pay_bill',
        args: {
          p_occurrence_id: op.occurrenceId,
          p_account_id: op.accountId,
          p_date: op.date,
          p_amount: op.amount,
          p_transaction_id: op.transactionId,
        },
      };
    case 'upsertAccount':
      return {
        kind: 'upsert',
        table: 'accounts',
        rows: [accountRow(workspaceId, op.account)],
        onConflict: 'id',
      };
    case 'logNotifications':
      return {
        kind: 'upsert',
        table: 'notification_events',
        rows: op.events.map((e) => ({
          workspace_id: workspaceId,
          dedupe_key: e.key,
          kind: e.kind,
          title: e.title,
          body: e.body,
          created_at: e.createdAt,
        })),
        onConflict: 'workspace_id,dedupe_key',
      };
    case 'savePreferences':
      return {
        kind: 'upsert',
        table: 'user_preferences',
        rows: [{ ...op.prefs }],
        onConflict: 'user_id',
        withUserId: true,
      };
  }
}

/**
 * Works out which operations a local command produced by comparing the state
 * before and after it. Keeps the store free of sync bookkeeping: every action
 * still just runs a pure command.
 */
export function diffOps(before: FinanceState, after: FinanceState): SyncOp[] {
  if (before === after) return [];
  const ops: SyncOp[] = [];
  const byId = <T extends { id: string }>(xs: readonly T[]) => new Map(xs.map((x) => [x.id, x]));

  // Accounts, income sources, goals: editable rows.
  const accts = byId(before.accounts);
  for (const a of after.accounts)
    if (accts.get(a.id) !== a) ops.push({ kind: 'upsertAccount', account: a });
  const incomes = byId(before.incomeSources);
  for (const s of after.incomeSources)
    if (incomes.get(s.id) !== s) ops.push({ kind: 'upsertIncomeSource', source: s });
  const goals = byId(before.goals);
  for (const g of after.goals) if (goals.get(g.id) !== g) ops.push({ kind: 'upsertGoal', goal: g });

  // Budgets.
  const plans = new Map(before.budgets.map((b) => [b.month, b]));
  for (const b of after.budgets)
    if (plans.get(b.month) !== b) ops.push({ kind: 'saveBudget', plan: b });

  // Assessments that are new or changed outside a purchase (purchase is handled with its transaction).
  const assessments = byId(before.assessments);
  for (const a of after.assessments) {
    const prev = assessments.get(a.id);
    if (prev === a || a.outcome === 'purchased') continue;
    if (prev?.outcome === 'purchased') continue; // reverted by deleting the transaction
    ops.push({ kind: 'upsertAssessment', assessment: a });
  }

  // Ledger.
  const txs = byId(before.transactions);
  const afterTx = byId(after.transactions);
  const receiptsBefore = byId(before.receipts);
  const newReceipts = after.receipts.filter((r) => !receiptsBefore.has(r.id));
  for (const tx of before.transactions)
    if (!afterTx.has(tx.id)) ops.push({ kind: 'deleteTransaction', id: tx.id });
  for (const tx of after.transactions) {
    const prev = txs.get(tx.id);
    if (prev === tx) continue;
    const receipt = newReceipts.find((r) => r.transactionId === tx.id);
    if (!prev) {
      if (receipt) ops.push({ kind: 'recordReceipt', receipt, tx });
      else if (tx.assessmentId) {
        const a = after.assessments.find((x) => x.id === tx.assessmentId);
        if (a && !assessments.has(a.id))
          ops.push({ kind: 'upsertAssessment', assessment: { ...a, outcome: 'pending' } });
        ops.push({
          kind: 'confirmAssessment',
          assessmentId: tx.assessmentId,
          accountId: tx.accountId,
          date: tx.date,
          transactionId: tx.id,
        });
      } else if (tx.billOccurrenceId) {
        ops.push({
          kind: 'payBill',
          occurrenceId: tx.billOccurrenceId,
          accountId: tx.accountId,
          date: tx.date,
          amount: tx.amount,
          transactionId: tx.id,
        });
      } else ops.push({ kind: 'createTransaction', tx });
    } else if (receipt) ops.push({ kind: 'applyReceipt', receipt, tx });
    else ops.push({ kind: 'updateTransaction', tx });
  }

  // Goal contributions not created by a transaction.
  const contributions = byId(before.goalContributions);
  for (const c of after.goalContributions) {
    if (!contributions.has(c.id) && !c.transactionId)
      ops.push({
        kind: 'goalContribution',
        id: c.id,
        goalId: c.goalId,
        amount: c.amount,
        date: c.date,
      });
  }

  // Alerts (deduplicated server-side by key).
  const keys = new Set(before.notificationLog.map((n) => n.key));
  const events = after.notificationLog.filter((n) => !keys.has(n.key));
  if (events.length) ops.push({ kind: 'logNotifications', events });
  return ops;
}

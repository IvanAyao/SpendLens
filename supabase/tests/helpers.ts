import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';

import type { FinanceState } from '@/domain/finance';
import { bootstrapPayload } from '@/services/sync/mappers';
import type { WorkspaceSnapshot } from '@/services/sync/rows';

import { asUser } from './db';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID_KEYS = new Set([
  'id',
  'accountId',
  'toAccountId',
  'goalId',
  'transactionId',
  'incomeSourceId',
  'billOccurrenceId',
  'assessmentId',
  'receiptId',
  'convertedTransactionId',
]);

/** Demo data uses readable ids ('gcash'); the database uses UUIDs. Category slugs are left alone. */
export function withUuids(state: FinanceState): FinanceState {
  const map = new Map<string, string>();
  const swap = (v: string) => {
    if (UUID.test(v)) return v;
    if (!map.has(v)) map.set(v, randomUUID());
    return map.get(v)!;
  };
  const walk = (node: unknown, inCategories: boolean): unknown => {
    if (Array.isArray(node)) return node.map((n) => walk(n, inCategories));
    if (node && typeof node === 'object') {
      return Object.fromEntries(
        Object.entries(node).map(([k, v]) => [
          k,
          !inCategories && ID_KEYS.has(k) && typeof v === 'string'
            ? swap(v)
            : walk(v, inCategories || k === 'categories'),
        ]),
      );
    }
    return node;
  };
  return walk(state, false) as FinanceState;
}

export async function bootstrap(db: PGlite, userId: string, state: FinanceState): Promise<string> {
  return asUser(db, userId, async (q) => {
    const r = await q.query<{ ws: string }>('select public.bootstrap_workspace($1::jsonb) as ws', [
      JSON.stringify(bootstrapPayload(state, { displayName: 'Test', path: 'complete' })),
    ]);
    return r.rows[0]!.ws;
  });
}

/** Reads every table the app loads, as the given user (so RLS applies). */
export async function snapshot(q: PGlite): Promise<WorkspaceSnapshot> {
  const all = async <T>(sql: string) => (await q.query<T>(sql)).rows;
  const [workspace] = await all<WorkspaceSnapshot['workspace']>(
    'select * from public.financial_workspaces',
  );
  return {
    workspace: workspace!,
    profile:
      (await all<NonNullable<WorkspaceSnapshot['profile']>>('select * from public.profiles'))[0] ??
      null,
    preferences:
      (
        await all<NonNullable<WorkspaceSnapshot['preferences']>>(
          'select * from public.user_preferences',
        )
      )[0] ?? null,
    accounts: await all('select * from public.accounts'),
    categories: await all('select * from public.categories'),
    incomeSources: await all('select * from public.income_sources'),
    budgetPlans: await all('select * from public.budget_plans'),
    budgetLimits: await all('select * from public.budget_category_limits'),
    billOccurrences: await all('select * from public.bill_occurrences'),
    goals: await all('select * from public.financial_goals'),
    goalContributions: await all('select * from public.goal_contributions'),
    assessments: await all('select * from public.purchase_assessments'),
    receipts: await all('select * from public.receipts'),
    transactions: await all('select * from public.transactions order by txn_date, created_at'),
    allocations: await all('select * from public.transaction_allocations'),
    notifications: await all('select * from public.notification_events'),
  };
}

export async function rpc<T = Record<string, unknown>>(
  q: PGlite,
  sql: string,
  params: unknown[] = [],
): Promise<T> {
  const r = await q.query<T>(
    sql,
    params.map((p) => (p !== null && typeof p === 'object' ? JSON.stringify(p) : p)),
  );
  return r.rows[0]!;
}

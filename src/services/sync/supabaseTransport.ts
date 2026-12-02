/** SyncTransport backed by supabase-js. All access is as the signed-in user, so RLS applies. */
import type { SupabaseClient } from '@supabase/supabase-js';

import { classifyPostgresError, type SyncTransport } from './engine';
import type { RemoteCall } from './ops';
import type { WorkspaceSnapshot } from './rows';

type Pg = { code?: string; message: string };

export function supabaseTransport(client: SupabaseClient): SyncTransport {
  const fail = (error: Pg, status?: number): never => {
    throw classifyPostgresError({ ...error, status });
  };
  // PostgREST caps responses (1000 rows by default), so read in pages.
  const PAGE = 1000;
  const all = async <T>(table: string, order = 'id'): Promise<T[]> => {
    const out: T[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error, status } = await client
        .from(table)
        .select('*')
        .order(order)
        .range(from, from + PAGE - 1);
      if (error) fail(error, status);
      out.push(...((data ?? []) as T[]));
      if (!data || data.length < PAGE) return out;
    }
  };

  return {
    async call(c: RemoteCall) {
      if (c.kind === 'rpc') {
        const { data, error, status } = await client.rpc(c.fn, c.args);
        if (error) fail(error, status);
        return data;
      }
      let rows = c.rows;
      if (c.withUserId) {
        const { data } = await client.auth.getUser();
        rows = rows.map((r) => ({ ...r, user_id: data.user?.id }));
      }
      const { error, status } = await client
        .from(c.table)
        .upsert(rows, { onConflict: c.onConflict });
      if (error) fail(error, status);
      return null;
    },

    async loadSnapshot() {
      const ws = await all<WorkspaceSnapshot['workspace']>('financial_workspaces');
      if (!ws[0]) return null;
      const [
        profiles,
        preferences,
        accounts,
        categories,
        incomeSources,
        budgetPlans,
        budgetLimits,
        billOccurrences,
        goals,
        goalContributions,
        assessments,
        receipts,
        transactions,
        allocations,
        notifications,
      ] = await Promise.all([
        all<NonNullable<WorkspaceSnapshot['profile']>>('profiles'),
        all<NonNullable<WorkspaceSnapshot['preferences']>>('user_preferences', 'user_id'),
        all<WorkspaceSnapshot['accounts'][number]>('accounts'),
        all<WorkspaceSnapshot['categories'][number]>('categories', 'id'),
        all<WorkspaceSnapshot['incomeSources'][number]>('income_sources'),
        all<WorkspaceSnapshot['budgetPlans'][number]>('budget_plans', 'month'),
        all<WorkspaceSnapshot['budgetLimits'][number]>('budget_category_limits', 'month'),
        all<WorkspaceSnapshot['billOccurrences'][number]>('bill_occurrences'),
        all<WorkspaceSnapshot['goals'][number]>('financial_goals'),
        all<WorkspaceSnapshot['goalContributions'][number]>('goal_contributions'),
        all<WorkspaceSnapshot['assessments'][number]>('purchase_assessments'),
        all<WorkspaceSnapshot['receipts'][number]>('receipts'),
        all<WorkspaceSnapshot['transactions'][number]>('transactions'),
        all<WorkspaceSnapshot['allocations'][number]>('transaction_allocations'),
        all<WorkspaceSnapshot['notifications'][number]>('notification_events'),
      ]);
      return {
        workspace: ws[0],
        profile: profiles[0] ?? null,
        preferences: preferences[0] ?? null,
        accounts,
        categories,
        incomeSources,
        budgetPlans,
        budgetLimits,
        billOccurrences,
        goals,
        goalContributions,
        assessments,
        receipts,
        transactions: [...transactions].sort((a, b) =>
          (a.txn_date + a.created_at).localeCompare(b.txn_date + b.created_at),
        ),
        allocations,
        notifications,
      };
    },
  };
}

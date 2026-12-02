/** A SyncTransport that talks to PGlite as a signed-in user, standing in for supabase-js. */
import type { PGlite } from '@electric-sql/pglite';

import { classifyPostgresError, type SyncTransport } from '@/services/sync/engine';
import type { RemoteCall } from '@/services/sync/ops';

import { asUser } from './db';
import { snapshot } from './helpers';

const IDENT = /^[a-z_]+$/;
const enc = (v: unknown) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v);

export function pgliteTransport(db: PGlite, userId: string): SyncTransport & { calls: number } {
  const run = async <T>(fn: (q: PGlite) => Promise<T>) => {
    try {
      return await asUser(db, userId, fn);
    } catch (e) {
      const err = e as { code?: string; message: string };
      throw classifyPostgresError({ code: err.code, message: err.message });
    }
  };
  const t = {
    calls: 0,
    async call(c: RemoteCall) {
      t.calls++;
      if (c.kind === 'rpc') {
        const keys = Object.keys(c.args);
        if (![c.fn, ...keys].every((k) => IDENT.test(k))) throw new Error('bad identifier');
        const sql = `select public.${c.fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`;
        return run(
          async (q) =>
            (
              await q.query<{ r: unknown }>(
                sql,
                keys.map((k) => enc(c.args[k])),
              )
            ).rows[0]?.r,
        );
      }
      return run(async (q) => {
        for (const raw of c.rows) {
          const row = c.withUserId ? { ...raw, user_id: userId } : raw;
          const cols = Object.keys(row);
          const conflict = c.onConflict.split(',');
          if (![c.table, ...cols, ...conflict].every((k) => IDENT.test(k)))
            throw new Error('bad identifier');
          const updates = cols
            .filter((k) => !conflict.includes(k))
            .map((k) => `${k} = excluded.${k}`);
          await q.query(
            `insert into public.${c.table} (${cols.join(', ')})
             select ${cols.join(', ')} from jsonb_populate_record(null::public.${c.table}, $1::jsonb)
             on conflict (${conflict.join(', ')}) do ${updates.length ? `update set ${updates.join(', ')}` : 'nothing'}`,
            [JSON.stringify(row)],
          );
        }
        return null;
      });
    },
    async loadSnapshot() {
      return run(async (q) => {
        const ws = await q.query('select 1 from public.financial_workspaces');
        return ws.rows.length ? snapshot(q) : null;
      });
    },
  };
  return t;
}

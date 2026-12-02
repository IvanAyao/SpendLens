/* Test harness: real Postgres (PGlite, WASM) with the Supabase auth shim and all migrations applied. */
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export async function createDb(): Promise<PGlite> {
  // Return dates and timestamps as strings, the way PostgREST/supabase-js does.
  const asText = (v: string) => v;
  const db = new PGlite({ parsers: { 1082: asText, 1114: asText, 1184: asText } });
  await db.exec(readFileSync(join(__dirname, 'shim.sql'), 'utf8'));
  await db.exec(`alter default privileges in schema public grant references, trigger, truncate on tables to anon, authenticated;`);
  const dir = join(__dirname, '..', 'migrations');
  for (const f of readdirSync(dir)
    .filter((x) => x.endsWith('.sql'))
    .sort()) {
    await db.exec(readFileSync(join(dir, f), 'utf8'));
  }
  // Like a new Supabase project: API roles get only REFERENCES/TRIGGER/TRUNCATE by
  // default. The migrations must grant everything the app needs (and revoke TRUNCATE).
  await db.exec(`grant select, insert, delete on storage.objects to authenticated;`);
  return db;
}

/** Runs `fn` as a signed-in user (role authenticated + JWT sub), inside a transaction that is committed. */
export async function asUser<T>(
  db: PGlite,
  userId: string,
  fn: (q: PGlite) => Promise<T>,
): Promise<T> {
  await db.exec(
    `set role authenticated; select set_config('request.jwt.claim.sub', '${userId}', false);`,
  );
  try {
    return await fn(db);
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

export async function addUser(db: PGlite, id: string): Promise<void> {
  await db.query('insert into auth.users (id, email) values ($1, $2)', [
    id,
    `${id.slice(0, 4)}@test.local`,
  ]);
}

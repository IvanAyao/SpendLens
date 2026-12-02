/**
 * Database tests: real Postgres (PGlite) running the production migrations.
 * Covers acceptance criterion 24 (data isolation) and balance consistency
 * between the SQL ledger and the TypeScript engine.
 */
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';

import { displayBalance, type FinanceState } from '@/domain/finance';
import { buildDemoState } from '@/mocks/demoData';
import { snapshotToFinanceState, transactionPayload } from '@/services/sync/mappers';

import { addUser, asUser, createDb } from './db';
import { bootstrap, rpc, snapshot, withUuids } from './helpers';

const TODAY = '2026-12-02';
const ALICE = randomUUID();
const BOB = randomUUID();

let db: PGlite;
let demo: FinanceState; // Alice's data, with UUID ids
let aliceWs: string;
let bobWs: string;

const acctId = (name: string) => demo.accounts.find((a) => a.name === name)!.id;
const expense = (over: Record<string, unknown> = {}) => ({
  id: randomUUID(),
  workspace_id: aliceWs,
  idempotency_key: randomUUID(),
  type: 'expense',
  amount: 15000,
  currency: 'PHP',
  account_id: acctId('Cash wallet'),
  txn_date: TODAY,
  merchant: 'Test',
  allocations: [{ category_id: 'food', amount: 15000 }],
  ...over,
});
const balanceOf = async (q: PGlite, accountId: string) =>
  Number(
    (
      await rpc<{ b: string }>(
        q,
        'select display_balance as b from public.account_balances where account_id = $1',
        [accountId],
      )
    ).b,
  );
const countTx = async (q: PGlite) =>
  (await rpc<{ n: number }>(q, 'select count(*)::int as n from public.transactions')).n;

beforeAll(async () => {
  db = await createDb();
  await addUser(db, ALICE);
  await addUser(db, BOB);

  demo = withUuids(buildDemoState(TODAY));
  aliceWs = await bootstrap(db, ALICE, demo);
  await asUser(db, ALICE, async (q) => {
    for (const t of demo.transactions) {
      // Bills, assessments and receipts are not part of the bootstrap; drop those links for the replay.
      const plain = {
        ...t,
        billOccurrenceId: undefined,
        assessmentId: undefined,
        receiptId: undefined,
      };
      await rpc(q, 'select * from public.create_transaction($1::jsonb)', [
        transactionPayload(aliceWs, plain),
      ]);
    }
  });

  const bobState = withUuids(buildDemoState(TODAY));
  bobWs = await bootstrap(db, BOB, { ...bobState, transactions: [] });
});

describe('balance consistency', () => {
  it('the account_balances view matches the engine for every demo account', async () => {
    await asUser(db, ALICE, async (q) => {
      for (const a of demo.accounts) {
        expect(await balanceOf(q, a.id)).toBe(displayBalance(a, demo.transactions));
      }
    });
  });

  it('state loaded back from the database gives the same balances and the same ledger', async () => {
    const loaded = await asUser(db, ALICE, async (q) => snapshotToFinanceState(await snapshot(q)));
    expect(loaded.transactions).toHaveLength(demo.transactions.length);
    for (const a of demo.accounts) {
      const back = loaded.accounts.find((x) => x.id === a.id)!;
      expect(back).toMatchObject({ openingBalance: a.openingBalance, type: a.type });
      expect(displayBalance(back, loaded.transactions)).toBe(displayBalance(a, demo.transactions));
    }
    expect(loaded.budgets[0]!.overallLimit).toBe(demo.budgets[0]!.overallLimit);
    expect(loaded.budgets[0]!.categoryLimits).toEqual(
      Object.fromEntries(Object.entries(demo.budgets[0]!.categoryLimits).filter(([, v]) => v > 0)),
    );
    expect(loaded.incomeSources.map((s) => s.amount).sort()).toEqual(
      demo.incomeSources.map((s) => s.amount).sort(),
    );
    expect(loaded.categories.find((c) => c.id === 'coffee')?.parentId).toBe('food');
  });

  it('editing an amount rebuilds postings and keeps a single category allocation in step', async () => {
    await asUser(db, ALICE, async (q) => {
      const cash = acctId('Cash wallet');
      const before = await balanceOf(q, cash);
      const tx = await rpc<{ id: string }>(
        q,
        'select * from public.create_transaction($1::jsonb)',
        [expense()],
      );
      expect(await balanceOf(q, cash)).toBe(before - 15000);
      await rpc(q, 'select * from public.update_transaction($1, $2::jsonb)', [
        tx.id,
        { amount: 12000 },
      ]);
      expect(await balanceOf(q, cash)).toBe(before - 12000);
      const alloc = await rpc<{ amount: string }>(
        q,
        'select amount from public.transaction_allocations where transaction_id = $1',
        [tx.id],
      );
      expect(Number(alloc.amount)).toBe(12000);
      await rpc(q, 'select public.delete_transaction($1)', [tx.id]);
      expect(await balanceOf(q, cash)).toBe(before);
    });
  });

  it('credit card spending raises the amount owed; a card payment is a transfer, not spending', async () => {
    await asUser(db, ALICE, async (q) => {
      const card = acctId('Credit card');
      const owedBefore = await balanceOf(q, card);
      await rpc(q, 'select * from public.create_transaction($1::jsonb)', [
        expense({ account_id: card }),
      ]);
      expect(await balanceOf(q, card)).toBe(owedBefore + 15000);
      await rpc(q, 'select * from public.create_transaction($1::jsonb)', [
        {
          ...expense(),
          type: 'transfer',
          account_id: acctId('GCash'),
          to_account_id: card,
          allocations: [],
        },
      ]);
      expect(await balanceOf(q, card)).toBe(owedBefore);
    });
  });
});

describe('data isolation (criterion 24)', () => {
  const tables = [
    'financial_workspaces',
    'profiles',
    'user_preferences',
    'accounts',
    'categories',
    'income_sources',
    'budget_plans',
    'budget_category_limits',
    'financial_goals',
    'transactions',
    'transaction_allocations',
    'transaction_postings',
    'goal_contributions',
    'account_balances',
  ];

  it.each(tables)('Bob sees none of Alice’s rows in %s', async (table) => {
    await asUser(db, BOB, async (q) => {
      const col = ['profiles'].includes(table)
        ? 'id'
        : table === 'user_preferences'
          ? 'user_id'
          : table === 'financial_workspaces'
            ? 'owner_id'
            : 'workspace_id';
      const target = ['profiles', 'user_preferences', 'financial_workspaces'].includes(table)
        ? ALICE
        : aliceWs;
      const r = await rpc<{ n: number }>(
        q,
        `select count(*)::int as n from public.${table} where ${col} = $1`,
        [target],
      );
      expect(r.n).toBe(0);
    });
  });

  it('Bob sees his own workspace', async () => {
    await asUser(db, BOB, async (q) => {
      const r = await rpc<{ n: number }>(
        q,
        'select count(*)::int as n from public.accounts where workspace_id = $1',
        [bobWs],
      );
      expect(r.n).toBeGreaterThan(0);
    });
  });

  it('Bob cannot write a transaction into Alice’s workspace', async () => {
    await asUser(db, BOB, async (q) => {
      await expect(
        rpc(q, 'select * from public.create_transaction($1::jsonb)', [expense()]),
      ).rejects.toThrow(/Not allowed/);
    });
  });

  it('Bob cannot change, delete or add to Alice’s accounts', async () => {
    const cash = acctId('Cash wallet');
    await asUser(db, BOB, async (q) => {
      const upd = await q.query('update public.accounts set opening_balance = 0 where id = $1', [
        cash,
      ]);
      expect(upd.affectedRows).toBe(0);
      const del = await q.query('delete from public.accounts where id = $1', [cash]);
      expect(del.affectedRows).toBe(0);
      await expect(
        q.query(
          "insert into public.accounts (id, workspace_id, name, type, currency, opening_balance) values ($1, $2, 'x', 'cash', 'PHP', 0)",
          [randomUUID(), aliceWs],
        ),
      ).rejects.toThrow(/row-level security/);
    });
    await asUser(db, ALICE, async (q) => {
      const a = demo.accounts.find((x) => x.id === cash)!;
      expect(
        Number(
          (
            await rpc<{ o: string }>(
              q,
              'select opening_balance as o from public.accounts where id = $1',
              [cash],
            )
          ).o,
        ),
      ).toBe(a.openingBalance);
    });
  });

  it('Bob cannot point his goal at Alice’s account', async () => {
    await asUser(db, BOB, async (q) => {
      await expect(
        q.query(
          "insert into public.financial_goals (id, workspace_id, name, target_amount, start_date, account_id) values ($1, $2, 'x', 100, $3, $4)",
          [randomUUID(), bobWs, TODAY, acctId('Cash wallet')],
        ),
      ).rejects.toThrow();
    });
  });

  it('Bob cannot edit, delete or pay Alice’s ledger through the functions', async () => {
    const aliceTx = await asUser(db, ALICE, async (q) =>
      rpc<{ id: string }>(q, 'select id from public.transactions limit 1'),
    );
    await asUser(db, BOB, async (q) => {
      await expect(
        rpc(q, 'select * from public.update_transaction($1, $2::jsonb)', [
          aliceTx.id,
          { amount: 1 },
        ]),
      ).rejects.toThrow(/Not allowed/);
      await expect(rpc(q, 'select public.delete_transaction($1)', [aliceTx.id])).rejects.toThrow(
        /Not allowed/,
      );
    });
    await asUser(db, ALICE, async (q) => {
      expect(
        (
          await rpc<{ n: number }>(
            q,
            'select count(*)::int as n from public.transactions where id = $1',
            [aliceTx.id],
          )
        ).n,
      ).toBe(1);
    });
  });

  it('signed-out (anon) requests read nothing and cannot call the ledger', async () => {
    await db.exec('set role anon');
    try {
      await expect(db.query('select * from public.accounts')).rejects.toThrow(/permission denied/);
      await expect(
        db.query('select public.create_transaction($1::jsonb)', [JSON.stringify(expense())]),
      ).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec('reset role');
    }
  });

  it('scan images are private to the uploader’s folder', async () => {
    await db.query(
      "insert into storage.objects (bucket_id, name, owner) values ('scan-images', $1, $2)",
      [`${ALICE}/a.jpg`, ALICE],
    );
    await asUser(db, BOB, async (q) => {
      expect(
        (await rpc<{ n: number }>(q, 'select count(*)::int as n from storage.objects')).n,
      ).toBe(0);
      await expect(
        q.query(
          "insert into storage.objects (bucket_id, name, owner) values ('scan-images', $1, $2)",
          [`${ALICE}/evil.jpg`, BOB],
        ),
      ).rejects.toThrow(/row-level security/);
      await q.query(
        "insert into storage.objects (bucket_id, name, owner) values ('scan-images', $1, $2)",
        [`${BOB}/mine.jpg`, BOB],
      );
    });
    await asUser(db, ALICE, async (q) => {
      expect(
        (await rpc<{ n: number }>(q, 'select count(*)::int as n from storage.objects')).n,
      ).toBe(1);
    });
  });
});

describe('ledger rules', () => {
  it('clients cannot insert into the ledger directly, only through the functions', async () => {
    await asUser(db, ALICE, async (q) => {
      await expect(
        q.query(
          "insert into public.transactions (id, workspace_id, idempotency_key, type, amount, currency, account_id, txn_date) values ($1, $2, 'k', 'income', 100, 'PHP', $3, $4)",
          [randomUUID(), aliceWs, acctId('GCash'), TODAY],
        ),
      ).rejects.toThrow(/permission denied/);
      await expect(q.query('delete from public.transaction_postings')).rejects.toThrow(
        /permission denied/,
      );
      // TRUNCATE skips RLS, so it must never be allowed.
      await expect(q.query('truncate public.accounts cascade')).rejects.toThrow(/permission denied/);
    });
  });

  it('create_transaction is idempotent: the same key returns the first row', async () => {
    await asUser(db, ALICE, async (q) => {
      const before = await countTx(q);
      const p = expense();
      const a = await rpc<{ id: string }>(q, 'select * from public.create_transaction($1::jsonb)', [
        p,
      ]);
      const b = await rpc<{ id: string }>(q, 'select * from public.create_transaction($1::jsonb)', [
        { ...p, id: randomUUID(), amount: 99900 },
      ]);
      expect(b.id).toBe(a.id);
      expect(await countTx(q)).toBe(before + 1);
    });
  });

  it('rejects invalid transactions with the engine’s rules', async () => {
    await asUser(db, ALICE, async (q) => {
      const call = (p: object) => rpc(q, 'select * from public.create_transaction($1::jsonb)', [p]);
      await expect(call(expense({ amount: 0 }))).rejects.toThrow(/greater than zero/);
      await expect(call(expense({ currency: 'USD' }))).rejects.toThrow(/Currency/);
      await expect(
        call(expense({ allocations: [{ category_id: 'food', amount: 100 }] })),
      ).rejects.toThrow(/add up/);
      await expect(call(expense({ allocations: [] }))).rejects.toThrow(/requires a category/);
      await expect(
        call(expense({ type: 'income', account_id: acctId('Credit card'), allocations: [] })),
      ).rejects.toThrow(/asset account/);
      await expect(
        call(expense({ type: 'debt_principal', to_account_id: acctId('GCash'), allocations: [] })),
      ).rejects.toThrow(/liability/);
    });
  });

  it('an assessment becomes exactly one expense, however many times it is confirmed', async () => {
    await asUser(db, ALICE, async (q) => {
      const id = randomUUID();
      await q.query(
        "insert into public.purchase_assessments (id, workspace_id, product_name, category_id, unit_price, quantity, price_source, is_mock) values ($1, $2, 'Headphones', 'shopping', 250000, 2, 'ai_estimate', true)",
        [id, aliceWs],
      );
      const before = await countTx(q);
      const gcash = acctId('GCash');
      const t1 = await rpc<{ id: string; amount: string; status: string }>(
        q,
        'select * from public.confirm_assessment_purchase($1, $2, $3)',
        [id, gcash, TODAY],
      );
      const t2 = await rpc<{ id: string }>(
        q,
        'select * from public.confirm_assessment_purchase($1, $2, $3)',
        [id, gcash, TODAY],
      );
      expect(t2.id).toBe(t1.id);
      expect(Number(t1.amount)).toBe(500000);
      expect(t1.status).toBe('estimated');
      expect(await countTx(q)).toBe(before + 1);
      const a = await rpc<{ outcome: string; converted_transaction_id: string }>(
        q,
        'select * from public.purchase_assessments where id = $1',
        [id],
      );
      expect(a).toMatchObject({ outcome: 'purchased', converted_transaction_id: t1.id });

      // The client cannot fake or undo the link itself: such edits are ignored.
      await q.query(
        "update public.purchase_assessments set converted_transaction_id = null, outcome = 'pending' where id = $1",
        [id],
      );
      expect(
        await rpc(
          q,
          'select outcome, converted_transaction_id from public.purchase_assessments where id = $1',
          [id],
        ),
      ).toEqual({
        outcome: 'purchased',
        converted_transaction_id: t1.id,
      });
      await expect(
        q.query(
          "insert into public.purchase_assessments (id, workspace_id, product_name, category_id, unit_price, quantity, price_source, outcome) values ($1, $2, 'x', 'shopping', 1, 1, 'manual', 'purchased')",
          [randomUUID(), aliceWs],
        ),
      ).rejects.toThrow(/permission denied/);

      // A receipt replaces the estimate on the same transaction rather than adding a second one.
      const r = await rpc<{ r: { kind: string; transaction_id: string } }>(
        q,
        'select public.apply_receipt_to_estimate($1, $2::jsonb, $3::jsonb) as r',
        [
          t1.id,
          { total: 489900, reference: 'OR-1', merchant: 'Store' },
          [{ category_id: 'shopping', amount: 489900 }],
        ],
      );
      expect(r.r).toMatchObject({ kind: 'created', transaction_id: t1.id });
      const after = await rpc<{ amount: string; status: string }>(
        q,
        'select * from public.transactions where id = $1',
        [t1.id],
      );
      expect(after).toMatchObject({ status: 'confirmed' });
      expect(Number(after.amount)).toBe(489900);
      expect(await countTx(q)).toBe(before + 1);
    });
  });

  it('a duplicate receipt is not logged twice', async () => {
    await asUser(db, ALICE, async (q) => {
      const before = await countTx(q);
      const receipt = {
        workspace_id: aliceWs,
        image_hash: 'abc123',
        reference: 'SI-0042',
        merchant: 'Demo Mart',
        total: 45000,
      };
      const txn = (k: string) => ({
        ...expense({ amount: 45000, allocations: [{ category_id: 'groceries', amount: 45000 }] }),
        idempotency_key: k,
      });
      const first = await rpc<{ r: { kind: string; transaction_id: string } }>(
        q,
        'select public.record_receipt($1::jsonb, $2::jsonb) as r',
        [receipt, txn('r1')],
      );
      expect(first.r.kind).toBe('created');
      // Same photo, new request.
      const second = await rpc<{ r: { kind: string; transaction_id: string } }>(
        q,
        'select public.record_receipt($1::jsonb, $2::jsonb) as r',
        [receipt, txn('r2')],
      );
      expect(second.r).toEqual(
        expect.objectContaining({ kind: 'duplicate', transaction_id: first.r.transaction_id }),
      );
      // Same reference and merchant, different photo.
      const third = await rpc<{ r: { kind: string } }>(
        q,
        'select public.record_receipt($1::jsonb, $2::jsonb) as r',
        [{ ...receipt, image_hash: 'other', merchant: 'demo mart' }, txn('r3')],
      );
      expect(third.r.kind).toBe('duplicate');
      expect(await countTx(q)).toBe(before + 1);
    });
  });

  it('paying a bill links it once; deleting the payment makes it upcoming again', async () => {
    await asUser(db, ALICE, async (q) => {
      const occ = randomUUID();
      await q.query(
        "insert into public.bill_occurrences (id, workspace_id, bill_id, name, kind, amount, due_date, category_id) values ($1, $2, 'internet', 'Internet', 'bill', 169900, $3, 'utilities')",
        [occ, aliceWs, TODAY],
      );
      const gcash = acctId('GCash');
      const t1 = await rpc<{ id: string }>(q, 'select * from public.pay_bill($1, $2, $3)', [
        occ,
        gcash,
        TODAY,
      ]);
      const t2 = await rpc<{ id: string }>(q, 'select * from public.pay_bill($1, $2, $3)', [
        occ,
        gcash,
        TODAY,
      ]);
      expect(t2.id).toBe(t1.id);
      expect(
        await rpc(q, 'select status, transaction_id from public.bill_occurrences where id = $1', [
          occ,
        ]),
      ).toEqual({ status: 'paid', transaction_id: t1.id });
      await rpc(q, 'select public.delete_transaction($1)', [t1.id]);
      expect(
        await rpc(q, 'select status, transaction_id from public.bill_occurrences where id = $1', [
          occ,
        ]),
      ).toEqual({ status: 'upcoming', transaction_id: null });
    });
  });

  it('the same money cannot be set aside for two goals', async () => {
    await asUser(db, ALICE, async (q) => {
      const savings = acctId('Maya Savings');
      const bal = await balanceOf(q, savings);
      const reserved = Number(
        (
          await rpc<{ s: string }>(
            q,
            'select coalesce(sum(c.amount), 0) as s from public.goal_contributions c join public.financial_goals g on g.id = c.goal_id where g.account_id = $1',
            [savings],
          )
        ).s,
      );
      const goal = randomUUID();
      await q.query(
        "insert into public.financial_goals (id, workspace_id, name, target_amount, start_date, account_id) values ($1, $2, 'Laptop', 9000000, $3, $4)",
        [goal, aliceWs, TODAY, savings],
      );
      const free = bal - reserved;
      await expect(
        rpc(q, 'select * from public.add_goal_contribution($1, $2, $3)', [goal, free + 1, TODAY]),
      ).rejects.toThrow(/already set aside/);
      const id = randomUUID();
      await rpc(q, 'select * from public.add_goal_contribution($1, $2, $3, $4)', [
        goal,
        free,
        TODAY,
        id,
      ]);
      // Retrying the same contribution id does not add it again.
      await rpc(q, 'select * from public.add_goal_contribution($1, $2, $3, $4)', [
        goal,
        free,
        TODAY,
        id,
      ]);
      expect(
        Number(
          (
            await rpc<{ s: string }>(
              q,
              'select sum(amount) as s from public.goal_contributions where goal_id = $1',
              [goal],
            )
          ).s,
        ),
      ).toBe(free);
      await expect(
        rpc(q, 'select * from public.add_goal_contribution($1, $2, $3)', [
          goal,
          -(free + 1),
          TODAY,
        ]),
      ).rejects.toThrow(/more than this goal holds/);
    });
  });

  it('bootstrap is idempotent and delete_my_data removes only the caller’s data', async () => {
    const again = await bootstrap(db, BOB, withUuids(buildDemoState(TODAY)));
    expect(again).toBe(bobWs);
    await asUser(db, BOB, async (q) => {
      await q.query('select public.delete_my_data()');
      expect(
        (await rpc<{ n: number }>(q, 'select count(*)::int as n from public.accounts')).n,
      ).toBe(0);
    });
    await asUser(db, ALICE, async (q) => {
      expect(
        (await rpc<{ n: number }>(q, 'select count(*)::int as n from public.accounts')).n,
      ).toBe(demo.accounts.length);
    });
  });
});

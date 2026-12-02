/**
 * End to end: the app's local commands produce outbox operations, the sync
 * engine sends them to real Postgres, and loading the workspace back gives
 * the same ledger and balances as the device.
 */
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';

import {
  addGoalContribution,
  addTransaction,
  applyReceiptToEstimate,
  confirmAssessmentPurchase,
  deleteTransaction,
  displayBalance,
  recordReceipt,
  saveAssessment,
  updateTransaction,
  type CommandContext,
  type FinanceState,
  type ReceiptExtraction,
} from '@/domain/finance';
import {
  diffOps,
  flushOutbox,
  snapshotToFinanceState,
  type QueuedOp,
  type SyncOp,
} from '@/services/sync';
import { buildInitialState } from '@/store/onboarding';

import { addUser, createDb } from './db';
import { pgliteTransport } from './pgliteTransport';

const TODAY = '2026-12-02';
const ctx: CommandContext = { newId: randomUUID, now: '2026-12-02T02:00:00.000Z' };
const peso = (n: number) => n * 100;

const receipt = (over: Partial<ReceiptExtraction> = {}): ReceiptExtraction => ({
  merchant: 'Demo Mart',
  date: TODAY,
  reference: 'OR-0001',
  currency: 'PHP',
  lines: [
    {
      description: 'Rice',
      quantity: 1,
      unitPrice: peso(400),
      lineTotal: peso(400),
      categoryId: 'groceries',
    },
    {
      description: 'Iced coffee',
      quantity: 1,
      unitPrice: peso(100),
      lineTotal: peso(100),
      categoryId: 'coffee',
    },
  ],
  subtotal: peso(500),
  discounts: 0,
  taxes: 0,
  serviceCharges: 0,
  total: peso(500),
  confidence: 0.95,
  ...over,
});

let db: PGlite;
const USER = randomUUID();

beforeAll(async () => {
  db = await createDb();
  await addUser(db, USER);
});

function initial(): FinanceState {
  return buildInitialState(
    {
      path: 'complete',
      displayName: 'Ivan',
      country: 'PH',
      currency: 'PHP',
      timeZone: 'Asia/Manila',
      monthlyIncome: peso(45000),
      incomeFrequency: 'semi_monthly',
      budgetMethod: '50_30_20',
      monthlyBudget: peso(25000),
      goal: { name: 'Emergency fund', target: peso(90000) },
      accounts: [
        { name: 'GCash', type: 'e_wallet', openingBalance: peso(12000) },
        { name: 'Savings', type: 'savings', openingBalance: peso(30000) },
        { name: 'Card', type: 'credit_card', openingBalance: peso(2000) },
      ],
    },
    TODAY,
    randomUUID,
  );
}

it('a session of local changes syncs to the database and loads back identically', async () => {
  let s = initial();
  const queue: SyncOp[] = [
    { kind: 'bootstrap', state: s, profile: { displayName: 'Ivan', path: 'complete' } },
  ];
  const step = (next: FinanceState) => {
    queue.push(...diffOps(s, next));
    s = next;
  };
  const gcash = s.accounts.find((a) => a.name === 'GCash')!.id;
  const card = s.accounts.find((a) => a.name === 'Card')!.id;

  // Manual expense, then an edit.
  const lunch = addTransaction(
    s,
    {
      idempotencyKey: randomUUID(),
      type: 'expense',
      amount: peso(250),
      currency: 'PHP',
      accountId: gcash,
      date: TODAY,
      merchant: 'Lunch',
      allocations: [{ categoryId: 'food', amount: peso(250) }],
      status: 'confirmed',
      tags: [],
    },
    ctx,
  );
  step(lunch.state);
  step(
    updateTransaction(s, lunch.transaction.id, {
      amount: peso(280),
      allocations: [{ categoryId: 'food', amount: peso(280) }],
    }),
  );

  // Something logged by mistake and deleted.
  const oops = addTransaction(
    s,
    {
      idempotencyKey: randomUUID(),
      type: 'expense',
      amount: peso(99),
      currency: 'PHP',
      accountId: card,
      date: TODAY,
      merchant: 'Oops',
      allocations: [{ categoryId: 'shopping', amount: peso(99) }],
      status: 'confirmed',
      tags: [],
    },
    ctx,
  );
  step(oops.state);
  step(deleteTransaction(s, oops.transaction.id));

  // Assessment → estimated purchase → corrected by the receipt.
  const aId = randomUUID();
  step(
    saveAssessment(s, {
      id: aId,
      createdAt: ctx.now,
      productName: 'Groceries',
      merchant: 'Demo Mart',
      categoryId: 'groceries',
      unitPrice: peso(520),
      quantity: 1,
      priceSource: 'ai_estimate',
      isMock: true,
      outcome: 'pending',
    }),
  );
  const est = confirmAssessmentPurchase(s, aId, { accountId: gcash, date: TODAY }, ctx);
  step(est.state);
  const applied = applyReceiptToEstimate(
    s,
    est.transaction.id,
    { extraction: receipt(), imageHash: 'img-1', fallbackCategoryId: 'groceries', isMock: true },
    ctx,
  );
  expect(applied.kind).toBe('created');
  step(applied.state);

  // A separate receipt scanned on the card.
  const scanned = recordReceipt(
    s,
    {
      extraction: receipt({ reference: 'SI-77', merchant: 'Corner Store' }),
      accountId: card,
      date: TODAY,
      imageHash: 'img-2',
      fallbackCategoryId: 'other',
      isMock: true,
      idempotencyKey: randomUUID(),
    },
    ctx,
  );
  expect(scanned.kind).toBe('created');
  step(scanned.state);

  // Goal money, budget change and a transfer.
  const goal = s.goals[0]!;
  step({ ...s, goals: [{ ...goal, accountId: s.accounts.find((a) => a.name === 'Savings')!.id }] });
  step(addGoalContribution(s, goal.id, peso(5000), TODAY, ctx));
  step({
    ...s,
    budgets: [
      {
        ...s.budgets[0]!,
        overallLimit: peso(24000),
        categoryLimits: { ...s.budgets[0]!.categoryLimits, coffee: peso(1500) },
      },
    ],
  });
  step(
    addTransaction(
      s,
      {
        idempotencyKey: randomUUID(),
        type: 'transfer',
        amount: peso(1000),
        currency: 'PHP',
        accountId: gcash,
        toAccountId: card,
        date: TODAY,
        allocations: [],
        status: 'confirmed',
        tags: [],
      },
      ctx,
    ).state,
  );

  const outbox: QueuedOp[] = queue.map((op) => ({ qid: randomUUID(), op, attempts: 0 }));
  const transport = pgliteTransport(db, USER);
  const r = await flushOutbox(outbox, transport, s.workspace.id);
  expect(r.rejected).toEqual([]);
  expect(r.needsReload).toBe(false);
  expect(r.remaining).toEqual([]);

  // Sending the whole outbox again (a retry after a lost response) changes nothing.
  const again = await flushOutbox(outbox, transport, s.workspace.id);
  expect(again.rejected).toEqual([]);

  const loaded = snapshotToFinanceState((await transport.loadSnapshot())!);
  expect(loaded.workspace.id).toBe(s.workspace.id);
  expect(loaded.transactions.map((t) => t.id).sort()).toEqual(
    s.transactions.map((t) => t.id).sort(),
  );
  for (const tx of s.transactions) {
    const back = loaded.transactions.find((t) => t.id === tx.id)!;
    expect({
      amount: back.amount,
      type: back.type,
      status: back.status,
      allocations: back.allocations,
    }).toEqual({
      amount: tx.amount,
      type: tx.type,
      status: tx.status,
      allocations: tx.allocations,
    });
  }
  for (const a of s.accounts) {
    expect(
      displayBalance(
        loaded.accounts.find((x) => x.id === a.id)!,
        loaded.transactions,
      ),
    ).toBe(displayBalance(a, s.transactions));
  }
  expect(loaded.receipts).toHaveLength(2);
  expect(loaded.assessments.find((a) => a.id === aId)).toMatchObject({
    outcome: 'purchased',
    convertedTransactionId: est.transaction.id,
  });
  expect(loaded.goalContributions.map((c) => c.amount)).toEqual([peso(5000)]);
  expect(loaded.budgets[0]).toMatchObject({ overallLimit: peso(24000) });
  expect(loaded.budgets[0]!.categoryLimits.coffee).toBe(peso(1500));
});

it('stops at a network failure and keeps the rest queued; rejections ask for a reload', async () => {
  const user = randomUUID();
  await addUser(db, user);
  const s = initial();
  const real = pgliteTransport(db, user);
  const ops: QueuedOp[] = [
    {
      qid: '1',
      op: { kind: 'bootstrap', state: s, profile: { displayName: 'X', path: 'quick' } },
      attempts: 0,
    },
    {
      qid: '2',
      op: {
        kind: 'createTransaction',
        tx: {
          id: randomUUID(),
          idempotencyKey: 'k',
          type: 'expense',
          amount: 100,
          currency: 'USD',
          accountId: s.accounts[0]!.id,
          date: TODAY,
          createdAt: ctx.now,
          allocations: [{ categoryId: 'food', amount: 100 }],
          status: 'confirmed',
          tags: [],
        },
      },
      attempts: 0,
    },
  ];
  let online = false;
  const flaky = {
    call: async (c: Parameters<typeof real.call>[0]) => {
      if (!online) throw new TypeError('Network request failed');
      return real.call(c);
    },
    loadSnapshot: real.loadSnapshot,
  };
  const offline = await flushOutbox(ops, flaky, s.workspace.id);
  expect(offline.offline).toBe(true);
  expect(offline.remaining.map((q) => [q.qid, q.attempts])).toEqual([
    ['1', 1],
    ['2', 0],
  ]);

  online = true;
  const back = await flushOutbox(offline.remaining, flaky, s.workspace.id);
  expect(back.remaining).toEqual([]);
  expect(back.rejected).toHaveLength(1);
  expect(back.rejected[0]!.message).toMatch(/Currency/);
  expect(back.needsReload).toBe(true);
});

import {
  addTransaction,
  confirmAssessmentPurchase,
  deleteTransaction,
  saveAssessment,
  type FinanceState,
} from '@/domain/finance';
import { buildInitialState } from '@/store/onboarding';
import { useAppStore } from '@/store/useAppStore';

import { classifyPostgresError, flushOutbox, type QueuedOp, type SyncTransport } from '../engine';
import { diffOps, toRemoteCall } from '../ops';

let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const ctx = { newId: id, now: '2026-12-02T00:00:00Z' };

const state = (): FinanceState =>
  buildInitialState(
    {
      path: 'quick',
      displayName: 'A',
      country: 'PH',
      currency: 'PHP',
      timeZone: 'Asia/Manila',
      budgetMethod: 'custom',
      monthlyBudget: 1500000,
      accounts: [{ name: 'GCash', type: 'e_wallet', openingBalance: 100000 }],
    },
    '2026-12-02',
    id,
  );
const expense = (s: FinanceState, key = id()) =>
  addTransaction(
    s,
    {
      idempotencyKey: key,
      type: 'expense',
      amount: 5000,
      currency: 'PHP',
      accountId: s.accounts[0]!.id,
      date: '2026-12-02',
      allocations: [{ categoryId: 'food', amount: 5000 }],
      status: 'confirmed',
      tags: [],
    },
    ctx,
  );

describe('diffOps', () => {
  it('turns local commands into the matching server calls', () => {
    const s0 = state();
    const r = expense(s0);
    expect(diffOps(s0, r.state).map((o) => o.kind)).toEqual(['createTransaction']);
    expect(diffOps(r.state, deleteTransaction(r.state, r.transaction.id))).toEqual([
      { kind: 'deleteTransaction', id: r.transaction.id },
    ]);
    expect(diffOps(s0, s0)).toEqual([]);
  });

  it('a confirmed assessment is sent as one confirm call with the local transaction id', () => {
    const s0 = state();
    const s1 = saveAssessment(s0, {
      id: 'a1',
      createdAt: '',
      productName: 'Shoes',
      categoryId: 'shopping',
      unitPrice: 250000,
      quantity: 1,
      priceSource: 'ai_estimate',
      isMock: true,
      outcome: 'pending',
    });
    const c = confirmAssessmentPurchase(
      s1,
      'a1',
      { accountId: s1.accounts[0]!.id, date: '2026-12-02' },
      ctx,
    );
    const ops = diffOps(s0, c.state);
    expect(ops.map((o) => o.kind)).toEqual(['upsertAssessment', 'confirmAssessment']);
    const call = toRemoteCall(ops[1]!, 'ws');
    expect(call).toMatchObject({
      kind: 'rpc',
      fn: 'confirm_assessment_purchase',
      args: { p_assessment_id: 'a1', p_transaction_id: c.transaction.id },
    });
    // The engine marks it purchased; that is never sent as an assessment edit.
    expect(diffOps(s1, c.state).map((o) => o.kind)).toEqual(['confirmAssessment']);
  });
});

describe('flushOutbox', () => {
  const op = (qid: string): QueuedOp => ({
    qid,
    op: { kind: 'deleteTransaction', id: qid },
    attempts: 0,
  });

  it('keeps everything from the first network failure onwards', async () => {
    const calls: string[] = [];
    const t: SyncTransport = {
      call: async (c) => {
        const tid = (c as unknown as { args: { p_id: string } }).args.p_id;
        calls.push(tid);
        if (tid === 'b') throw new TypeError('Network request failed');
      },
      loadSnapshot: async () => null,
    };
    const r = await flushOutbox([op('a'), op('b'), op('c')], t, 'ws');
    expect(calls).toEqual(['a', 'b']);
    expect(r.remaining.map((q) => q.qid)).toEqual(['b', 'c']);
    expect(r.offline).toBe(true);
  });

  it('classifies validation and permission errors as permanent, outages as retryable', () => {
    expect(classifyPostgresError({ code: '22023', message: 'x' }).retryable).toBe(false);
    expect(classifyPostgresError({ code: '42501', message: 'x' }).retryable).toBe(false);
    expect(classifyPostgresError({ message: 'x', status: 503 }).retryable).toBe(true);
    expect(classifyPostgresError({ message: 'x', status: 429 }).retryable).toBe(true);
    expect(classifyPostgresError({ message: 'x', status: 401 }).retryable).toBe(false);
  });
});

describe('store outbox', () => {
  beforeEach(() => useAppStore.getState().resetAll());

  it('queues changes only in cloud mode, starting with the workspace bootstrap', () => {
    const answers = {
      path: 'quick' as const,
      displayName: 'A',
      country: 'PH',
      currency: 'PHP',
      timeZone: 'Asia/Manila',
      budgetMethod: 'custom' as const,
      monthlyBudget: 1500000,
      accounts: [],
    };
    useAppStore.getState().completeOnboarding(answers);
    expect(useAppStore.getState().outbox).toEqual([]);

    useAppStore.getState().resetAll();
    useAppStore.getState().adoptCloudWorkspace('user-1', null);
    useAppStore.getState().completeOnboarding(answers);
    expect(useAppStore.getState().outbox.map((q) => q.op.kind)).toEqual([
      'bootstrap',
      'savePreferences',
    ]);
    const f = useAppStore.getState().finance!;
    useAppStore
      .getState()
      .addTransaction({
        idempotencyKey: 'k1',
        type: 'expense',
        amount: 100,
        currency: 'PHP',
        accountId: f.accounts[0]!.id,
        date: '2026-12-02',
        allocations: [{ categoryId: 'food', amount: 100 }],
        status: 'confirmed',
        tags: [],
      });
    expect(useAppStore.getState().outbox.at(-1)!.op.kind).toBe('createTransaction');
  });

  it('never queues demo data, even when signed in', () => {
    useAppStore.getState().adoptCloudWorkspace('user-1', null);
    useAppStore.getState().startDemo();
    const f = useAppStore.getState().finance!;
    useAppStore
      .getState()
      .addTransaction({
        idempotencyKey: 'k2',
        type: 'expense',
        amount: 100,
        currency: 'PHP',
        accountId: f.accounts[0]!.id,
        date: '2026-12-02',
        allocations: [{ categoryId: 'food', amount: 100 }],
        status: 'confirmed',
        tags: [],
      });
    expect(useAppStore.getState().outbox).toEqual([]);
  });
});

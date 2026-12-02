import { assessAffordability } from '../affordability';
import { confirmAssessmentPurchase, saveAssessment, setAssessmentOutcome } from '../commands';
import { displayBalance } from '../ledger';
import { computeSafeToSpend } from '../safeToSpend';
import type { PurchaseAssessment } from '../types';
import { baseState, ctx, peso, plan } from './fixtures';

const shoes: PurchaseAssessment = {
  id: 'a1',
  createdAt: '2026-12-10T02:00:00Z',
  productName: 'Running shoes',
  merchant: 'Demo Sports',
  categoryId: 'shopping',
  unitPrice: peso(2500),
  quantity: 1,
  priceRange: { low: peso(2200), high: peso(3400) },
  priceSource: 'ai_estimate',
  isMock: true,
  outcome: 'pending',
};

describe('pre-purchase assessments', () => {
  it('4. assessments never create expenses or change balances', () => {
    const s0 = baseState();
    let s = saveAssessment(s0, shoes);
    s = setAssessmentOutcome(s, 'a1', 'skipped');
    s = setAssessmentOutcome(s, 'a1', 'saved_for_later');
    const sts = computeSafeToSpend(s, '2026-12-10');
    assessAffordability({ unitPrice: shoes.unitPrice, quantity: 1, categoryId: 'shopping', accountId: 'gcash' }, sts, s);
    expect(s.transactions).toHaveLength(0);
    expect(computeSafeToSpend(s, '2026-12-10')).toEqual(computeSafeToSpend(s0, '2026-12-10'));
    expect(displayBalance(s.accounts[1]!, s.transactions)).toBe(peso(8000));
  });

  it('5. editing price, quantity or category recalculates affordability', () => {
    const s = baseState({ budgets: [plan({ savingsAllocation: 0 })] });
    const sts = computeSafeToSpend(s, '2026-12-10');
    const base = { unitPrice: peso(500), quantity: 1, categoryId: 'shopping' };
    const r1 = assessAffordability(base, sts, s);
    const r2 = assessAffordability({ ...base, unitPrice: peso(2800) }, sts, s);
    const r3 = assessAffordability({ ...base, quantity: 7 }, sts, s);
    const r4 = assessAffordability({ ...base, categoryId: 'coffee', unitPrice: peso(1200) }, sts, s);
    expect(r1.total).toBe(peso(500));
    expect(r3.total).toBe(peso(3500));
    expect(r1.checks.find((c) => c.key === 'category')!.after).toBe(peso(2500));
    expect(r2.checks.find((c) => c.key === 'category')!.status).toBe('amber');
    expect(r3.checks.find((c) => c.key === 'category')!.status).toBe('red');
    expect(r4.checks.find((c) => c.key === 'category')!.label).toBe('Coffee budget');
    expect(r4.checks.find((c) => c.key === 'category')!.status).toBe('red');
  });

  it('reports the most restrictive status with triggers, uncertainty and liquidity caveats', () => {
    const s = baseState({ budgets: [plan({ savingsAllocation: 0 })] });
    const sts = computeSafeToSpend(s, '2026-12-10');
    const green = assessAffordability({ unitPrice: peso(100), quantity: 1, categoryId: 'shopping' }, sts, s);
    expect(green.status).toBe('green');
    expect(green.liquidityUnknown).toBe(true);
    const red = assessAffordability({ unitPrice: peso(2500), quantity: 1, categoryId: 'shopping', accountId: 'cash' }, sts, s);
    expect(red.status).toBe('red');
    expect(red.triggers.map((t) => t.key)).toContain('daily');
    expect(red.triggers.map((t) => t.key)).toContain('account');
    const unsure = assessAffordability(
      { unitPrice: peso(2500), quantity: 1, categoryId: 'shopping', priceRange: { low: peso(2000), high: peso(3200) } },
      computeSafeToSpend(baseState({ budgets: [plan({ savingsAllocation: 0, overallLimit: peso(200000) })], accounts: baseState().accounts.map((a) => (a.id === 'gcash' ? { ...a, openingBalance: peso(900000) } : a)) }), '2026-12-10'),
      s,
    );
    expect(unsure.uncertain).toBe(true);
  });

  it('is gray with no budget and no accounts', () => {
    const s = baseState({ accounts: [], budgets: [] });
    const r = assessAffordability({ unitPrice: peso(100), quantity: 1, categoryId: 'food' }, computeSafeToSpend(s, '2026-12-10'), s);
    expect(r.status).toBe('gray');
  });

  it('6 & 23. a confirmed purchase creates exactly one transaction, even when confirmed repeatedly', () => {
    const c = ctx();
    let s = saveAssessment(baseState(), shoes);
    const first = confirmAssessmentPurchase(s, 'a1', { accountId: 'gcash', date: '2026-12-10' }, c);
    s = first.state;
    const second = confirmAssessmentPurchase(s, 'a1', { accountId: 'cash', date: '2026-12-11' }, c);
    // simulate a concurrent request built from the pre-confirmation state, then merged
    const stale = confirmAssessmentPurchase(saveAssessment(baseState(), shoes), 'a1', { accountId: 'gcash', date: '2026-12-10' }, c);
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.state.transactions).toHaveLength(1);
    expect(first.transaction.status).toBe('estimated');
    expect(first.transaction.assessmentId).toBe('a1');
    expect(stale.transaction.idempotencyKey).toBe(first.transaction.idempotencyKey);
    expect(s.assessments[0]!.outcome).toBe('purchased');
    expect(displayBalance(s.accounts[1]!, s.transactions)).toBe(peso(5500));
  });
});

import { computeBudgetSummary } from '../budget';
import { explainSafeToSpend, findUngroundedAmounts, groundedAmounts } from '../explain';
import { formatMoney } from '../money';
import { evaluateBudgetAlerts, visibleEvents } from '../notifications';
import { monthReport, monthlyInsights } from '../reports';
import { computeSafeToSpend } from '../safeToSpend';
import { baseState, peso, tx } from './fixtures';

describe('notifications (criterion 21)', () => {
  it('fires each threshold once per budget period', () => {
    const s = baseState({ transactions: [tx({ type: 'expense', amount: peso(850), allocations: [{ categoryId: 'coffee', amount: peso(850) }] })] });
    const first = evaluateBudgetAlerts(computeBudgetSummary(s, '2026-12'), [], 'PHP', 'now');
    const coffee = visibleEvents(first).filter((e) => e.key.includes('coffee'));
    expect(coffee).toHaveLength(1);
    expect(coffee[0]!.title).toBe('80% of Coffee budget used');
    const second = evaluateBudgetAlerts(computeBudgetSummary(s, '2026-12'), first, 'PHP', 'now');
    expect(second).toHaveLength(0);
    const nextMonth = evaluateBudgetAlerts(computeBudgetSummary({ ...s, transactions: s.transactions.map((t) => ({ ...t, date: '2027-01-02' })) }, '2027-01'), first, 'PHP', 'now');
    expect(nextMonth.length).toBeGreaterThan(0);
  });

  it('fires an over-limit alert after 100%', () => {
    const s = baseState({ transactions: [tx({ type: 'expense', amount: peso(1500), allocations: [{ categoryId: 'coffee', amount: peso(1500) }] })] });
    const ev = visibleEvents(evaluateBudgetAlerts(computeBudgetSummary(s, '2026-12'), [], 'PHP', 'now'));
    expect(ev.find((e) => e.key.includes('coffee'))!.body).toContain('₱500.00 over');
    expect(ev.every((e) => e.kind === 'actual')).toBe(true);
  });
});

describe('reports (criterion 26)', () => {
  it('reconcile with recorded transactions', () => {
    const txs = [
      tx({ type: 'expense', amount: peso(1000), merchant: 'Cafe', allocations: [{ categoryId: 'coffee', amount: peso(1000) }] }),
      tx({ type: 'expense', amount: peso(900), merchant: 'Mart', status: 'estimated', allocations: [{ categoryId: 'groceries', amount: peso(600) }, { categoryId: 'household', amount: peso(300) }] }),
      tx({ type: 'refund', amount: peso(100), merchant: 'Mart', allocations: [{ categoryId: 'household', amount: peso(100) }] }),
      tx({ type: 'income', amount: peso(20000), accountId: 'gcash' }),
      tx({ type: 'transfer', amount: peso(500), accountId: 'gcash', toAccountId: 'cash' }),
      tx({ type: 'savings_contribution', amount: peso(2000), accountId: 'gcash', toAccountId: 'savings' }),
    ];
    const r = monthReport(txs, '2026-12');
    expect(r.spending).toBe(peso(1800));
    expect(r.byCategory.reduce((a, b) => a + b.amount, 0)).toBe(r.spending);
    expect(r.byMerchant.reduce((a, b) => a + b.amount, 0)).toBe(r.spending);
    expect(r.daily.reduce((a, b) => a + b.amount, 0)).toBe(r.spending);
    expect(r.estimatedSpending + r.confirmedSpending).toBe(r.spending);
    expect(r.income).toBe(peso(20000));
    expect(r.savingsRate).toBe(0.1);
    expect(computeBudgetSummary(baseState({ transactions: txs }), '2026-12').actualSpending).toBe(r.spending);
  });

  it('insights only compare months with enough history and label projections', () => {
    const s = baseState({ transactions: [tx({ type: 'expense', amount: peso(500), date: '2026-12-01' })] });
    const ins = monthlyInsights(s.transactions, s.categories, '2026-12', '2026-12-10', (m) => formatMoney(m));
    expect(ins.some((i) => i.id.startsWith('up-'))).toBe(false);
    expect(ins.find((i) => i.id === 'projection')?.isProjection).toBe(true);
  });
});

describe('AI explanations (criterion 30)', () => {
  it('deterministic explanation only mentions engine figures', () => {
    const r = computeSafeToSpend(baseState(), '2026-12-10');
    const text = explainSafeToSpend(r, 'PHP').join('\n');
    expect(findUngroundedAmounts(text, groundedAmounts(r))).toEqual([]);
  });

  it('rejects explanations that invent totals', () => {
    const r = computeSafeToSpend(baseState(), '2026-12-10');
    const invented = `You can spend ${formatMoney(r.discretionary ?? 0)} this month, and you saved ₱12,345.67 last month.`;
    expect(findUngroundedAmounts(invented, groundedAmounts(r))).toEqual(['₱12,345.67']);
  });
});

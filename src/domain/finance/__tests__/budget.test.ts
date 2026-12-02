import { computeBudgetSummary, fiftyThirtyTwenty, planForMonth } from '../budget';
import { expectedIncomeForMonth, expectedDatesInMonth } from '../income';
import { computeSafeToSpend } from '../safeToSpend';
import type { IncomeSource } from '../types';
import { baseState, peso, plan, tx } from './fixtures';

const salary: IncomeSource = {
  id: 'salary',
  name: 'Salary',
  kind: 'salary',
  amount: peso(20000),
  currency: 'PHP',
  frequency: 'semi_monthly',
  anchorDate: '2026-01-15',
  accountId: 'gcash',
  active: true,
};

describe('income', () => {
  it('projects recurring schedules', () => {
    expect(expectedDatesInMonth(salary, '2026-02')).toEqual(['2026-02-15', '2026-02-28']);
    expect(expectedDatesInMonth({ ...salary, frequency: 'monthly', anchorDate: '2026-01-31' }, '2026-11')).toEqual(['2026-11-30']);
    expect(expectedDatesInMonth({ ...salary, frequency: 'biweekly', anchorDate: '2026-11-20' }, '2026-12')).toEqual([
      '2026-12-04',
      '2026-12-18',
    ]);
    expect(expectedDatesInMonth({ ...salary, frequency: 'weekly', anchorDate: '2026-12-03' }, '2026-12')).toHaveLength(5);
    expect(expectedDatesInMonth({ ...salary, frequency: 'one_time', anchorDate: '2026-12-20' }, '2026-11')).toEqual([]);
  });

  it('marks expected occurrences received only when an income transaction exists', () => {
    const s = baseState({
      incomeSources: [salary],
      transactions: [tx({ type: 'income', amount: peso(20000), accountId: 'gcash', incomeSourceId: 'salary', date: '2026-12-15' })],
    });
    const exp = expectedIncomeForMonth(s.incomeSources, s.transactions, '2026-12');
    expect(exp.map((e) => e.received)).toEqual([true, false]);
  });

  it('2. expected income does not increase available cash', () => {
    const without = computeSafeToSpend(baseState(), '2026-12-10');
    const withExpected = computeSafeToSpend(baseState({ incomeSources: [salary] }), '2026-12-10');
    expect(withExpected.totalAccountFunds).toBe(without.totalAccountFunds);
    expect(withExpected.liquidityDiscretionary).toBe(without.liquidityDiscretionary);
    expect(withExpected.budget.plannedIncome).toBe(peso(40000));
    expect(withExpected.budget.receivedIncome).toBe(0);
  });
});

describe('monthly budget', () => {
  it('3. calculates remaining allocations, nested categories without double counting', () => {
    const s = baseState({
      incomeSources: [salary],
      transactions: [
        tx({ type: 'expense', amount: peso(300), allocations: [{ categoryId: 'coffee', amount: peso(300) }] }),
        tx({ type: 'expense', amount: peso(700), allocations: [{ categoryId: 'food', amount: peso(700) }] }),
        tx({ type: 'expense', amount: peso(1000), allocations: [{ categoryId: 'shopping', amount: peso(1000) }] }),
      ],
    });
    const b = computeBudgetSummary(s, '2026-12');
    expect(b.actualSpending).toBe(peso(2000)); // coffee counted once
    const food = b.categories.find((c) => c.categoryId === 'food')!;
    const coffee = b.categories.find((c) => c.categoryId === 'coffee')!;
    expect(food.spent).toBe(peso(1000)); // own 700 + child 300
    expect(food.ownSpent).toBe(peso(700));
    expect(food.remaining).toBe(peso(4000));
    expect(coffee.remaining).toBe(peso(700));
    expect(b.remainingOverall).toBe(peso(18000));
    expect(b.plannedAllocations).toBe(peso(25000));
    expect(b.unallocatedIncome).toBe(peso(15000));
  });

  it('warns when allocations exceed planned income or category limits exceed the total', () => {
    const s = baseState({
      incomeSources: [{ ...salary, frequency: 'monthly', amount: peso(15000) }],
      budgets: [plan({ categoryLimits: { food: peso(15000), shopping: peso(9000), coffee: peso(16000) } })],
    });
    const codes = computeBudgetSummary(s, '2026-12').warnings.map((w) => w.code);
    expect(codes).toContain('allocations_exceed_income');
    expect(codes).toContain('categories_exceed_overall');
    expect(codes).toContain('children_exceed_parent');
  });

  it('budgets recur and adjustments never touch historical transactions', () => {
    const s = baseState({ transactions: [tx({ type: 'expense', amount: peso(500), date: '2026-11-05' })], budgets: [plan({ month: '2026-11' })] });
    expect(planForMonth(s.budgets, '2027-01')?.overallLimit).toBe(peso(20000));
    const adjusted = { ...s, budgets: [...s.budgets, plan({ month: '2026-12', overallLimit: peso(10000) })] };
    expect(computeBudgetSummary(adjusted, '2026-11').remainingOverall).toBe(peso(19500));
    expect(adjusted.transactions).toEqual(s.transactions);
  });

  it('carries rollover balances when enabled', () => {
    const s = baseState({
      budgets: [plan({ month: '2026-11', rollover: true }), plan({ month: '2026-12', rollover: true })],
      transactions: [tx({ type: 'expense', amount: peso(15000), date: '2026-11-05' })],
    });
    const b = computeBudgetSummary(s, '2026-12');
    expect(b.rolloverIn).toBe(peso(5000));
    expect(b.remainingOverall).toBe(peso(25000));
  });

  it('50/30/20 template sums exactly', () => {
    const t = fiftyThirtyTwenty(3333333);
    expect(t.needs + t.wants + t.savings).toBe(3333333);
  });
});

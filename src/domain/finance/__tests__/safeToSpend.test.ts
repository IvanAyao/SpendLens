import { addGoalContribution, addTransaction, payBill } from '../commands';
import { computeSafeToSpend } from '../safeToSpend';
import type { BillOccurrence, Goal } from '../types';
import { baseState, ctx, draft, peso, plan, tx } from './fixtures';

const rent: BillOccurrence = {
  id: 'rent-dec',
  billId: 'rent',
  name: 'Rent',
  kind: 'bill',
  amount: peso(6000),
  dueDate: '2026-12-15',
  categoryId: 'housing',
  status: 'upcoming',
};

const efund: Goal = {
  id: 'efund',
  name: 'Emergency fund',
  targetAmount: peso(60000),
  startDate: '2026-06-01',
  targetDate: '2027-06-01',
  priority: 1,
  accountId: 'gcash',
  icon: 'shield',
  lifecycle: 'active',
};

describe('safe-to-spend', () => {
  it('distinguishes funds, budget, reservations and discretionary', () => {
    const s = baseState({ billOccurrences: [rent], budgets: [plan({ savingsAllocation: peso(1000) })] });
    const r = computeSafeToSpend(s, '2026-12-10');
    expect(r.totalAccountFunds).toBe(peso(10000)); // cash + gcash (savings excluded)
    expect(r.remainingSpendingBudget).toBe(peso(20000));
    expect(r.reservedBills).toBe(peso(6000));
    expect(r.reservedGoals).toBe(peso(1000));
    expect(r.liquidityDiscretionary).toBe(peso(3000));
    expect(r.budgetDiscretionary).toBe(peso(14000));
    expect(r.discretionary).toBe(peso(3000));
    expect(r.basis).toBe('balances_and_budget');
    expect(r.remainingDays).toBe(22);
    expect(r.dailyAllowance).toBe(Math.floor(peso(3000) / 22));
  });

  it('labels a budget-only figure as an estimate', () => {
    const s = baseState({ accounts: [] });
    const r = computeSafeToSpend(s, '2026-12-10');
    expect(r.basis).toBe('budget_estimate');
    expect(r.totalAccountFunds).toBeNull();
    expect(r.discretionary).toBe(peso(20000));
  });

  it('reports insufficient data with no accounts and no budget', () => {
    const r = computeSafeToSpend(baseState({ accounts: [], budgets: [] }), '2026-12-10');
    expect(r.basis).toBe('insufficient_data');
    expect(r.discretionary).toBeNull();
  });

  it('14 & 29. paying a bill moves it from reserved to spent without double deduction', () => {
    const c = ctx();
    const before = computeSafeToSpend(baseState({ billOccurrences: [rent], accounts: baseState().accounts.map((a) => (a.id === 'gcash' ? { ...a, openingBalance: peso(30000) } : a)) }), '2026-12-10');
    const s0 = baseState({ billOccurrences: [rent], accounts: baseState().accounts.map((a) => (a.id === 'gcash' ? { ...a, openingBalance: peso(30000) } : a)) });
    const { state, transaction } = payBill(s0, 'rent-dec', { accountId: 'gcash', date: '2026-12-10' }, c);
    const after = computeSafeToSpend(state, '2026-12-10');
    expect(state.billOccurrences[0]!.status).toBe('paid');
    expect(after.reservedBills).toBe(0);
    expect(after.budget.actualSpending).toBe(peso(6000));
    expect(after.discretionary).toBe(before.discretionary);
    expect(after.liquidityDiscretionary).toBe(before.liquidityDiscretionary);
    expect(after.budgetDiscretionary).toBe(before.budgetDiscretionary);
    // paying twice is idempotent
    const again = payBill(state, 'rent-dec', { accountId: 'gcash', date: '2026-12-10' }, c);
    expect(again.created).toBe(false);
    expect(again.transaction.id).toBe(transaction.id);
    expect(again.state.transactions).toHaveLength(1);
  });

  it('16. reserved goal funds are not discretionary', () => {
    const c = ctx();
    const s = addGoalContribution(baseState({ goals: [efund], budgets: [plan({ savingsAllocation: 0 })] }), 'efund', peso(5000), '2026-12-02', c);
    const r = computeSafeToSpend(s, '2026-12-10');
    expect(r.totalAccountFunds).toBe(peso(10000));
    expect(r.reservedGoals).toBe(peso(5000));
    expect(r.liquidityDiscretionary).toBe(peso(5000));
  });

  it('a savings transfer is not deducted twice (balance and planned savings)', () => {
    const c = ctx();
    const s0 = baseState({ budgets: [plan({ savingsAllocation: peso(3000) })] });
    const before = computeSafeToSpend(s0, '2026-12-10');
    const s1 = addTransaction(s0, draft({ type: 'savings_contribution', amount: peso(3000), accountId: 'gcash', toAccountId: 'savings' }), c).state;
    const after = computeSafeToSpend(s1, '2026-12-10');
    expect(after.totalAccountFunds).toBe(peso(7000));
    expect(after.reservedGoals).toBe(0);
    expect(after.liquidityDiscretionary).toBe(before.liquidityDiscretionary);
  });

  it('daily allowance modes: dynamic, reset and rollover', () => {
    const txs = [
      tx({ type: 'expense', amount: peso(400), date: '2026-12-10', accountId: 'gcash' }),
      tx({ type: 'expense', amount: peso(1000), date: '2026-12-02', accountId: 'gcash' }),
    ];
    const rich = baseState().accounts.map((a) => (a.id === 'gcash' ? { ...a, openingBalance: peso(100000) } : a));
    const mk = (mode: 'dynamic' | 'reset' | 'rollover') =>
      computeSafeToSpend(baseState({ accounts: rich, transactions: txs, budgets: [plan({ overallLimit: peso(31000), allowanceMode: mode, savingsAllocation: 0 })] }), '2026-12-10');

    const dyn = mk('dynamic');
    // budget remaining 31000 - 1400 = 29600; start of day = 30000 over 22 days
    expect(dyn.dailyAllowance).toBe(Math.floor(peso(30000) / 22));
    expect(dyn.remainingToday).toBe(Math.floor(peso(30000) / 22) - peso(400));

    const reset = mk('reset');
    expect(reset.dailyAllowance).toBe(peso(1000)); // 31000 / 31 days
    expect(reset.remainingToday).toBe(peso(600));

    const roll = mk('rollover');
    // 10 days × 1000 accrued − 1400 spent
    expect(roll.remainingToday).toBe(peso(8600));
  });

  it('weekly limits are measured on the calendar week', () => {
    const s = baseState({
      budgets: [plan({ weeklyLimit: peso(3000) })],
      transactions: [tx({ type: 'expense', amount: peso(1000), date: '2026-12-08' }), tx({ type: 'expense', amount: peso(999), date: '2026-12-06' })],
    });
    expect(computeSafeToSpend(s, '2026-12-10').remainingThisWeek).toBe(peso(2000));
  });
});

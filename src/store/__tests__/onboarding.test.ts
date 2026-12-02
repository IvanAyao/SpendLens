import { addTransaction, computeNetWorth, computeSafeToSpend, validateTransaction } from '@/domain/finance';

import { buildInitialState } from '../onboarding';

let n = 0;
const id = () => `id-${++n}`;

describe('onboarding', () => {
  it('quick start gives a budget-based estimate with no accounts', () => {
    const s = buildInitialState(
      { path: 'quick', displayName: 'Ana', country: 'PH', currency: 'PHP', timeZone: 'Asia/Manila', budgetMethod: 'custom', monthlyBudget: 1500000, accounts: [] },
      '2026-12-10',
      id,
    );
    const r = computeSafeToSpend(s, '2026-12-10');
    expect(r.basis).toBe('budget_estimate');
    expect(r.discretionary).toBe(1500000);
    expect(s.incomeSources).toHaveLength(0);
    expect(s.accounts).toHaveLength(1);
  });

  it('complete setup creates accounts, income and goal', () => {
    const s = buildInitialState(
      {
        path: 'complete', displayName: 'Ana', country: 'PH', currency: 'PHP', timeZone: 'Asia/Manila',
        monthlyIncome: 4000000, incomeFrequency: 'semi_monthly', budgetMethod: '50_30_20', monthlyBudget: 3000000,
        goal: { name: 'Emergency fund', target: 10000000 },
        accounts: [{ name: 'GCash', type: 'e_wallet', openingBalance: 500000 }, { name: 'Savings', type: 'savings', openingBalance: 2000000 }],
      },
      '2026-12-10',
      id,
    );
    expect(s.accounts[0]!.includeInSpendingFunds).toBe(true);
    expect(s.accounts[1]!.includeInSpendingFunds).toBe(false);
    expect(s.incomeSources[0]!.amount).toBe(2000000);
    expect(s.budgets[0]!.savingsAllocation).toBe(1000000);
    expect(s.goals).toHaveLength(1);
    expect(computeSafeToSpend(s, '2026-12-10').totalAccountFunds).toBe(500000);
    expect(() => s.transactions.forEach((t) => validateTransaction(t, s.accounts, s.workspace))).not.toThrow();
  });
});

describe('quick start purchases', () => {
  it('can log a purchase without claiming any account balance', () => {
    const s = buildInitialState(
      { path: 'quick', displayName: 'A', country: 'PH', currency: 'PHP', timeZone: 'Asia/Manila', budgetMethod: 'custom', monthlyBudget: 1500000, accounts: [] },
      '2026-12-10',
      id,
    );
    const acct = s.accounts[0]!;
    const r = addTransaction(s, { idempotencyKey: 'k', type: 'expense', amount: 18500, currency: 'PHP', accountId: acct.id, date: '2026-12-10', allocations: [{ categoryId: 'coffee', amount: 18500 }], status: 'confirmed', tags: [] }, { newId: id, now: '' });
    const sts = computeSafeToSpend(r.state, '2026-12-10');
    expect(sts.basis).toBe('budget_estimate');
    expect(sts.discretionary).toBe(1500000 - 18500);
    expect(computeNetWorth(r.state.accounts, r.state.transactions).netWorth).toBe(0);
  });
});

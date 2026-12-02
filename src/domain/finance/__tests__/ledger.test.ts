import { addTransaction, deleteTransaction, updateTransaction } from '../commands';
import { computeBudgetSummary } from '../budget';
import { computeNetWorth, displayBalance, totalIncome, totalSpending } from '../ledger';
import { acct, baseState, ctx, draft, peso } from './fixtures';

const bal = (s: ReturnType<typeof baseState>, id: string) =>
  displayBalance(s.accounts.find((a) => a.id === id)!, s.transactions);

describe('ledger and balances', () => {
  it('1. income updates the correct account', () => {
    const c = ctx();
    const { state } = addTransaction(baseState(), draft({ type: 'income', amount: peso(30000), accountId: 'gcash' }), c);
    expect(bal(state, 'gcash')).toBe(peso(38000));
    expect(bal(state, 'cash')).toBe(peso(2000));
    expect(totalIncome(state.transactions, '2026-12-01', '2026-12-31')).toBe(peso(30000));
  });

  it('10. transfers do not count as income or expenses', () => {
    const { state } = addTransaction(
      baseState(),
      draft({ type: 'transfer', amount: peso(1000), accountId: 'gcash', toAccountId: 'cash' }),
      ctx(),
    );
    expect(bal(state, 'gcash')).toBe(peso(7000));
    expect(bal(state, 'cash')).toBe(peso(3000));
    expect(totalIncome(state.transactions, '2026-12-01', '2026-12-31')).toBe(0);
    expect(totalSpending(state.transactions, '2026-12-01', '2026-12-31')).toBe(0);
  });

  it('11. credit card purchases increase liabilities and count as spending', () => {
    const { state } = addTransaction(baseState(), draft({ type: 'expense', amount: peso(2500), accountId: 'card' }), ctx());
    expect(bal(state, 'card')).toBe(peso(2500)); // owed
    expect(totalSpending(state.transactions, '2026-12-01', '2026-12-31')).toBe(peso(2500));
    expect(computeNetWorth(state.accounts, state.transactions).liabilities).toBe(peso(2500));
  });

  it('12. credit card payments do not double-count expenses', () => {
    const c = ctx();
    let s = addTransaction(baseState(), draft({ type: 'expense', amount: peso(2500), accountId: 'card' }), c).state;
    s = addTransaction(s, draft({ type: 'transfer', amount: peso(2500), accountId: 'gcash', toAccountId: 'card' }), c).state;
    expect(bal(s, 'card')).toBe(0);
    expect(bal(s, 'gcash')).toBe(peso(5500));
    expect(totalSpending(s.transactions, '2026-12-01', '2026-12-31')).toBe(peso(2500));
  });

  it('13. loan proceeds are not income; principal reduces liability; interest is an expense', () => {
    const c = ctx();
    let s = baseState();
    s = addTransaction(s, draft({ type: 'transfer', amount: peso(10000), accountId: 'loan', toAccountId: 'gcash' }), c).state;
    expect(bal(s, 'loan')).toBe(peso(10000));
    expect(bal(s, 'gcash')).toBe(peso(18000));
    expect(totalIncome(s.transactions, '2026-12-01', '2026-12-31')).toBe(0);

    s = addTransaction(s, draft({ type: 'debt_principal', amount: peso(1000), accountId: 'gcash', toAccountId: 'loan' }), c).state;
    s = addTransaction(
      s,
      draft({ type: 'interest', amount: peso(150), accountId: 'gcash', allocations: [{ categoryId: 'debt_fees', amount: peso(150) }] }),
      c,
    ).state;
    expect(bal(s, 'loan')).toBe(peso(9000));
    expect(bal(s, 'gcash')).toBe(peso(16850));
    expect(totalSpending(s.transactions, '2026-12-01', '2026-12-31')).toBe(peso(150));
  });

  it('15. savings transfers do not count as spending', () => {
    const { state } = addTransaction(
      baseState(),
      draft({ type: 'savings_contribution', amount: peso(3000), accountId: 'gcash', toAccountId: 'savings' }),
      ctx(),
    );
    expect(totalSpending(state.transactions, '2026-12-01', '2026-12-31')).toBe(0);
    expect(bal(state, 'savings')).toBe(peso(53000));
  });

  it('18. editing or deleting transactions recalculates balances and budgets', () => {
    const c = ctx();
    const r = addTransaction(baseState(), draft({ type: 'expense', amount: peso(500), accountId: 'gcash' }), c);
    let s = r.state;
    expect(bal(s, 'gcash')).toBe(peso(7500));
    s = updateTransaction(s, r.transaction.id, { amount: peso(800) });
    expect(bal(s, 'gcash')).toBe(peso(7200));
    expect(computeBudgetSummary(s, '2026-12').actualSpending).toBe(peso(800));
    expect(s.transactions[0]!.allocations[0]!.amount).toBe(peso(800));
    s = deleteTransaction(s, r.transaction.id);
    expect(bal(s, 'gcash')).toBe(peso(8000));
    expect(computeBudgetSummary(s, '2026-12').actualSpending).toBe(0);
  });

  it('19. refunds update accounts and budgets', () => {
    const c = ctx();
    let s = addTransaction(baseState(), draft({ type: 'expense', amount: peso(1200), accountId: 'gcash', allocations: [{ categoryId: 'shopping', amount: peso(1200) }] }), c).state;
    s = addTransaction(s, draft({ type: 'refund', amount: peso(400), accountId: 'gcash', allocations: [{ categoryId: 'shopping', amount: peso(400) }] }), c).state;
    expect(bal(s, 'gcash')).toBe(peso(7200));
    const sum = computeBudgetSummary(s, '2026-12');
    expect(sum.actualSpending).toBe(peso(800));
    expect(sum.categories.find((x) => x.categoryId === 'shopping')!.remaining).toBe(peso(2200));
  });

  it('25. net worth counts each account once and excludes excluded accounts', () => {
    const s = baseState({
      accounts: [
        acct('cash', 'cash', 1000),
        acct('cash', 'cash', 1000), // duplicate id must not double count
        acct('car', 'other_asset', 500000, { includeInSpendingFunds: false }),
        acct('old', 'checking', 999, { includeInNetWorth: false }),
        acct('card', 'credit_card', 2000),
      ],
    });
    const nw = computeNetWorth(s.accounts, s.transactions);
    expect(nw.assets).toBe(peso(501000));
    expect(nw.liabilities).toBe(peso(2000));
    expect(nw.netWorth).toBe(peso(499000));
    expect(nw.liquid).toBe(peso(1000));
  });

  it('rejects mismatched currency and broken allocations', () => {
    expect(() => addTransaction(baseState(), draft({ type: 'expense', amount: 100, currency: 'USD' }), ctx())).toThrow();
    expect(() =>
      addTransaction(baseState(), draft({ type: 'expense', amount: 100, allocations: [{ categoryId: 'food', amount: 90 }] }), ctx()),
    ).toThrow();
    expect(() => addTransaction(baseState(), draft({ type: 'income', amount: 100, accountId: 'card' }), ctx())).toThrow();
  });
});

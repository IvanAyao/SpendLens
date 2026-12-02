import { DEFAULT_CATEGORIES } from '../categories';
import type { CommandContext, TransactionDraft } from '../commands';
import type { Account, BudgetPlan, FinanceState, Transaction } from '../types';

export const peso = (n: number) => n * 100;

export function ctx(): CommandContext {
  let i = 0;
  return { newId: () => `id-${++i}`, now: '2026-12-10T02:00:00.000Z' };
}

export const acct = (id: string, type: Account['type'], opening: number, extra: Partial<Account> = {}): Account => ({
  id,
  name: id,
  type,
  currency: 'PHP',
  openingBalance: peso(opening),
  archived: false,
  includeInNetWorth: true,
  includeInSpendingFunds: ['cash', 'checking', 'digital_bank', 'e_wallet'].includes(type),
  ...extra,
});

export const plan = (extra: Partial<BudgetPlan> = {}): BudgetPlan => ({
  month: '2026-12',
  method: 'custom',
  overallLimit: peso(20000),
  categoryLimits: { food: peso(5000), coffee: peso(1000), shopping: peso(3000), groceries: peso(6000) },
  savingsAllocation: peso(5000),
  debtAllocation: 0,
  emergencyReserve: 0,
  rollover: false,
  allowanceMode: 'dynamic',
  ...extra,
});

export function baseState(extra: Partial<FinanceState> = {}): FinanceState {
  return {
    workspace: { id: 'w1', currency: 'PHP', timeZone: 'Asia/Manila', country: 'PH' },
    accounts: [
      acct('cash', 'cash', 2000),
      acct('gcash', 'e_wallet', 8000),
      acct('savings', 'savings', 50000),
      acct('card', 'credit_card', 0),
      acct('loan', 'loan', 0),
    ],
    categories: DEFAULT_CATEGORIES,
    transactions: [],
    incomeSources: [],
    budgets: [plan()],
    billOccurrences: [],
    goals: [],
    goalContributions: [],
    assessments: [],
    receipts: [],
    notificationLog: [],
    ...extra,
  };
}

let k = 0;
export function draft(over: Partial<TransactionDraft> & Pick<TransactionDraft, 'type' | 'amount'>): TransactionDraft {
  const categorised = ['expense', 'refund', 'interest'].includes(over.type);
  return {
    idempotencyKey: `k-${++k}`,
    currency: 'PHP',
    accountId: 'cash',
    date: '2026-12-10',
    allocations: categorised ? [{ categoryId: 'food', amount: over.amount }] : [],
    status: 'confirmed',
    tags: [],
    ...over,
  };
}

export function tx(over: Partial<Transaction> & Pick<Transaction, 'type' | 'amount'>): Transaction {
  const d = draft(over);
  return { id: over.id ?? `t-${++k}`, createdAt: '2026-12-10T00:00:00Z', ...d, ...over } as Transaction;
}

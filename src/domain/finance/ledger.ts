/**
 * Ledger: the single source of truth for account balances.
 *
 * Every transaction expands into postings (changes in an account's *net value*:
 * assets count positive, liabilities negative). A balance is always
 *   opening net value + Σ postings
 * and is never stored as an independently editable number.
 *
 * Classification rules (what counts as spending / income) live here too,
 * so transfers, card payments, loan proceeds and savings moves are handled
 * consistently everywhere.
 */
import { inRange, type ISODate } from './dates';
import { assertMinor, assertPositiveMinor, isSupportedCurrency, sum, type Minor } from './money';
import type {
  Account,
  AccountClass,
  AccountType,
  Allocation,
  Posting,
  Transaction,
  TransactionType,
  Workspace,
} from './types';

const LIABILITY_TYPES: readonly AccountType[] = ['credit_card', 'loan', 'other_liability'];
/** Accounts that can hold spendable money. Investments and other assets never do. */
const LIQUID_TYPES: readonly AccountType[] = ['cash', 'savings', 'checking', 'digital_bank', 'e_wallet'];

export function accountClass(type: AccountType): AccountClass {
  return LIABILITY_TYPES.includes(type) ? 'liability' : 'asset';
}

export function isLiquid(type: AccountType): boolean {
  return LIQUID_TYPES.includes(type);
}

/**
 * An untracked account records where purchases were paid from without
 * tracking a balance (quick-start users). It never counts toward funds or
 * net worth, so no balance claim is ever made for it.
 */
export function isUntracked(account: Pick<Account, 'includeInNetWorth' | 'includeInSpendingFunds'>): boolean {
  return !account.includeInNetWorth && !account.includeInSpendingFunds;
}

/** Default for "include in available spending funds" when a user creates an account. */
export function defaultIncludeInSpending(type: AccountType): boolean {
  return ['cash', 'checking', 'digital_bank', 'e_wallet'].includes(type);
}

const TRANSFER_LIKE: readonly TransactionType[] = ['transfer', 'debt_principal', 'savings_contribution'];
const CATEGORISED: readonly TransactionType[] = ['expense', 'refund', 'interest'];

export class LedgerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LedgerError';
  }
}

/** Validates a transaction against the workspace and account list. Throws LedgerError. */
export function validateTransaction(tx: Transaction, accounts: readonly Account[], workspace: Workspace): void {
  assertPositiveMinor(tx.amount);
  if (tx.currency !== workspace.currency || !isSupportedCurrency(tx.currency)) {
    throw new LedgerError(
      `Transaction currency ${tx.currency} does not match workspace currency ${workspace.currency}`,
    );
  }
  const from = accounts.find((a) => a.id === tx.accountId);
  if (!from) throw new LedgerError(`Unknown account ${tx.accountId}`);
  if (TRANSFER_LIKE.includes(tx.type)) {
    if (!tx.toAccountId) throw new LedgerError(`${tx.type} requires a destination account`);
    if (tx.toAccountId === tx.accountId) throw new LedgerError('Cannot transfer to the same account');
    const to = accounts.find((a) => a.id === tx.toAccountId);
    if (!to) throw new LedgerError(`Unknown account ${tx.toAccountId}`);
    if (tx.type === 'debt_principal' && accountClass(to.type) !== 'liability') {
      throw new LedgerError('Debt principal repayments must go to a liability account');
    }
  }
  if (tx.type === 'income' && accountClass(from.type) === 'liability') {
    throw new LedgerError('Income must be received into an asset account');
  }
  if (tx.type === 'adjustment' && !tx.adjustmentDirection) {
    throw new LedgerError('Adjustments need a direction');
  }
  if (CATEGORISED.includes(tx.type)) {
    if (tx.allocations.length === 0) throw new LedgerError(`${tx.type} requires a category`);
    tx.allocations.forEach((a) => assertMinor(a.amount, 'allocation'));
    if (sum(tx.allocations.map((a) => a.amount)) !== tx.amount) {
      throw new LedgerError('Category allocations must add up to the transaction amount');
    }
  }
}

/** Expands one transaction into ledger postings. Postings always net to the economic effect. */
export function postingsFor(tx: Transaction): Posting[] {
  const p = (accountId: string, delta: Minor): Posting => ({ transactionId: tx.id, accountId, delta });
  switch (tx.type) {
    case 'income':
    case 'refund':
      return [p(tx.accountId, tx.amount)];
    case 'expense':
    case 'interest':
      // On a credit card this makes net value more negative = more owed.
      return [p(tx.accountId, -tx.amount)];
    case 'transfer':
    case 'debt_principal':
    case 'savings_contribution':
      // Loan proceeds are a transfer *from* the loan account: owed goes up, cash goes up.
      // Card payments are a transfer *to* the card: cash goes down, owed goes down.
      return [p(tx.accountId, -tx.amount), p(tx.toAccountId as string, tx.amount)];
    case 'adjustment':
      return [p(tx.accountId, tx.adjustmentDirection === 'decrease' ? -tx.amount : tx.amount)];
  }
}

export function allPostings(transactions: readonly Transaction[]): Posting[] {
  return transactions.flatMap(postingsFor);
}

export interface BalanceOptions {
  /** Only include transactions dated on or before this local date. */
  asOf?: ISODate;
}

/** Net value of an account: assets positive, liabilities negative. */
export function netValue(account: Account, transactions: readonly Transaction[], opts: BalanceOptions = {}): Minor {
  const opening = accountClass(account.type) === 'liability' ? 0 - account.openingBalance : account.openingBalance;
  let total = opening;
  for (const tx of transactions) {
    if (opts.asOf && tx.date > opts.asOf) continue;
    for (const posting of postingsFor(tx)) {
      if (posting.accountId === account.id) total += posting.delta;
    }
  }
  assertMinor(total, 'balance');
  return total;
}

/** Balance as shown to the user: money held (assets) or amount owed (liabilities). */
export function displayBalance(account: Account, transactions: readonly Transaction[], opts: BalanceOptions = {}): Minor {
  const nv = netValue(account, transactions, opts);
  return accountClass(account.type) === 'liability' ? 0 - nv : nv;
}

export function balancesById(accounts: readonly Account[], transactions: readonly Transaction[]): Record<string, Minor> {
  const out: Record<string, Minor> = {};
  for (const a of accounts) out[a.id] = displayBalance(a, transactions);
  return out;
}

/* ---------------------------- Classification --------------------------- */

/**
 * Signed spending contributions by category for one transaction.
 * Expense and interest add, refunds subtract, everything else contributes nothing
 * (transfers, card payments, savings moves, principal repayments, adjustments).
 */
export function spendingAllocations(tx: Transaction): Allocation[] {
  if (tx.type === 'expense' || tx.type === 'interest') return tx.allocations;
  if (tx.type === 'refund') return tx.allocations.map((a) => ({ ...a, amount: -a.amount }));
  return [];
}

export function spendingAmount(tx: Transaction): Minor {
  return sum(spendingAllocations(tx).map((a) => a.amount));
}

/** Earned income. Loan proceeds are transfers, so they are never income. */
export function incomeAmount(tx: Transaction): Minor {
  return tx.type === 'income' ? tx.amount : 0;
}

export function transactionsInRange(
  transactions: readonly Transaction[],
  start: ISODate,
  end: ISODate,
): Transaction[] {
  return transactions.filter((t) => inRange(t.date, start, end));
}

export function totalSpending(transactions: readonly Transaction[], start: ISODate, end: ISODate): Minor {
  return sum(transactionsInRange(transactions, start, end).map(spendingAmount));
}

export function totalIncome(transactions: readonly Transaction[], start: ISODate, end: ISODate): Minor {
  return sum(transactionsInRange(transactions, start, end).map(incomeAmount));
}

/** Spending by the exact category on each allocation (no roll-up). */
export function spendingByCategory(
  transactions: readonly Transaction[],
  start: ISODate,
  end: ISODate,
): Record<string, Minor> {
  const out: Record<string, Minor> = {};
  for (const tx of transactionsInRange(transactions, start, end)) {
    for (const a of spendingAllocations(tx)) {
      out[a.categoryId] = (out[a.categoryId] ?? 0) + a.amount;
    }
  }
  return out;
}

/* ------------------------------ Net worth ------------------------------ */

export interface NetWorth {
  assets: Minor;
  liabilities: Minor;
  netWorth: Minor;
  liquid: Minor;
}

/** Net worth = recorded assets − recorded liabilities. Each account counts exactly once. */
export function computeNetWorth(accounts: readonly Account[], transactions: readonly Transaction[]): NetWorth {
  let assets = 0;
  let liabilities = 0;
  let liquid = 0;
  const seen = new Set<string>();
  for (const a of accounts) {
    if (seen.has(a.id) || a.archived || !a.includeInNetWorth) continue;
    seen.add(a.id);
    const bal = displayBalance(a, transactions);
    if (accountClass(a.type) === 'liability') liabilities += bal;
    else {
      assets += bal;
      if (isLiquid(a.type)) liquid += bal;
    }
  }
  return { assets, liabilities, netWorth: assets - liabilities, liquid };
}

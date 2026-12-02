/** CSV export of transactions. Amounts are written as decimals from integer minor units. */
import { toDecimalString } from './money';
import type { Account, Category, Transaction } from './types';

const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function transactionsToCsv(txs: readonly Transaction[], categories: readonly Category[], accounts: readonly Account[]): string {
  const cat = (id: string) => categories.find((c) => c.id === id)?.name ?? id;
  const acc = (id?: string) => (id ? (accounts.find((a) => a.id === id)?.name ?? id) : '');
  const header = ['date', 'type', 'amount', 'currency', 'account', 'to_account', 'merchant', 'item', 'categories', 'status', 'price_source', 'notes', 'id'];
  const rows = [...txs]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map((t) =>
      [
        t.date,
        t.type,
        toDecimalString(t.amount, t.currency),
        t.currency,
        acc(t.accountId),
        acc(t.toAccountId),
        t.merchant ?? '',
        t.productName ?? '',
        t.allocations.map((a) => `${cat(a.categoryId)}:${toDecimalString(a.amount, t.currency)}`).join('; '),
        t.status,
        t.priceSource ?? '',
        t.notes ?? '',
        t.id,
      ]
        .map((v) => esc(String(v)))
        .join(','),
    );
  return [header.join(','), ...rows].join('\n');
}

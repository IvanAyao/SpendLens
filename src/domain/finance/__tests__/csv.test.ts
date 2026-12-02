import { transactionsToCsv } from '../csv';
import { baseState, peso, tx } from './fixtures';

describe('CSV export', () => {
  it('writes exact decimal amounts and escapes text', () => {
    const s = baseState();
    const csv = transactionsToCsv(
      [tx({ type: 'expense', amount: peso(1234) + 50, merchant: 'Café, "Best"', allocations: [{ categoryId: 'coffee', amount: peso(1234) + 50 }] })],
      s.categories,
      s.accounts,
    );
    const [header, row] = csv.split('\n');
    expect(header!.startsWith('date,type,amount')).toBe(true);
    expect(row).toContain('1234.50');
    expect(row).toContain('"Café, ""Best"""');
    expect(row).toContain('Coffee:1234.50');
  });
});

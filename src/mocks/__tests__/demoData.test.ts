import { computeSafeToSpend, validateTransaction } from '@/domain/finance';

import { buildDemoState } from '../demoData';

describe('demo data', () => {
  it.each(['2026-12-01', '2026-12-10', '2026-12-31', '2027-02-28'])('is valid on %s', (today) => {
    const s = buildDemoState(today);
    const keys = new Set(s.transactions.map((t) => t.idempotencyKey));
    expect(keys.size).toBe(s.transactions.length);
    for (const t of s.transactions) {
      expect(() => validateTransaction(t, s.accounts, s.workspace)).not.toThrow();
      expect(t.date <= today).toBe(true);
    }
    const r = computeSafeToSpend(s, today);
    expect(r.basis).toBe('balances_and_budget');
    expect(r.discretionary).not.toBeNull();
  });
});

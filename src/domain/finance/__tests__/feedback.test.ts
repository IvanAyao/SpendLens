import { addTransaction } from '../commands';
import { buildPostPurchaseFeedback } from '../feedback';
import { computeSafeToSpend } from '../safeToSpend';
import { baseState, ctx, draft, peso, plan } from './fixtures';

describe('post-purchase feedback', () => {
  it('reports before/after figures and category warnings from engine output only', () => {
    const s0 = baseState({ budgets: [plan({ savingsAllocation: 0 })] });
    const before = computeSafeToSpend(s0, '2026-12-10');
    const r = addTransaction(s0, draft({ type: 'expense', amount: peso(950), accountId: 'gcash', allocations: [{ categoryId: 'coffee', amount: peso(950) }] }), ctx());
    const after = computeSafeToSpend(r.state, '2026-12-10');
    const fb = buildPostPurchaseFeedback(r.transaction, before, after, 'PHP');
    const coffee = fb.items.find((i) => i.label === 'Coffee budget left')!;
    expect(coffee.before).toBe(peso(1000));
    expect(coffee.after).toBe(peso(50));
    expect(fb.messages.some((m) => m.text.includes('95% of your coffee budget'))).toBe(true);
    expect(fb.items[1]!.before! - fb.items[1]!.after!).toBe(peso(950));
  });
});

import { applyReceiptToEstimate, autoLogEligibility, confirmAssessmentPurchase, deleteTransaction, recordReceipt, saveAssessment } from '../commands';
import { findEstimatedMatches } from '../duplicates';
import { totalSpending, displayBalance } from '../ledger';
import { allocateReceipt, validateReceipt } from '../receipts';
import type { ReceiptExtraction } from '../types';
import { baseState, ctx, peso } from './fixtures';

const grocery: ReceiptExtraction = {
  merchant: 'Demo Mart',
  date: '2026-12-10',
  reference: 'OR-0001',
  currency: 'PHP',
  lines: [
    { description: 'Rice 5kg', quantity: 1, unitPrice: peso(400), lineTotal: peso(400), categoryId: 'groceries' },
    { description: 'Eggs', quantity: 2, unitPrice: peso(150), lineTotal: peso(300), categoryId: 'groceries' },
    { description: 'Detergent', quantity: 1, unitPrice: peso(200), lineTotal: peso(200), categoryId: 'household' },
    { description: 'Iced coffee', quantity: 1, unitPrice: peso(100), lineTotal: peso(100), categoryId: 'coffee' },
  ],
  subtotal: peso(1000),
  discounts: 0,
  taxes: 0,
  serviceCharges: 0,
  total: peso(1000),
  cashTendered: peso(1500),
  change: peso(500),
  confidence: 0.95,
};

const input = (over = {}) => ({
  extraction: grocery,
  accountId: 'gcash',
  date: '2026-12-10',
  imageHash: 'hash-1',
  fallbackCategoryId: 'other',
  isMock: true,
  idempotencyKey: 'scan-1',
  ...over,
});

describe('receipts', () => {
  it('7. allocations reconcile with the total and overall spending increases once', () => {
    const r = recordReceipt(baseState(), input(), ctx());
    if (r.kind !== 'created') throw new Error(r.kind);
    expect(r.transaction.amount).toBe(peso(1000));
    expect(r.transaction.allocations).toEqual([
      { categoryId: 'groceries', amount: peso(700) },
      { categoryId: 'household', amount: peso(200) },
      { categoryId: 'coffee', amount: peso(100) },
    ]);
    expect(totalSpending(r.state.transactions, '2026-12-01', '2026-12-31')).toBe(peso(1000));
  });

  it('spreads discounts, taxes and charges without double counting', () => {
    const ex: ReceiptExtraction = { ...grocery, discounts: peso(100), serviceCharges: peso(33), total: peso(933) };
    const v = validateReceipt(ex);
    expect(v.ok).toBe(true);
    const alloc = allocateReceipt(ex, v.total!, 'other');
    expect(alloc.reduce((a, b) => a + b.amount, 0)).toBe(peso(933));
  });

  it('uses the amount paid, not cash tendered, and flags mismatches', () => {
    expect(validateReceipt(grocery).total).toBe(peso(1000));
    const wrong = validateReceipt({ ...grocery, total: peso(1500) });
    expect(wrong.ok).toBe(false);
    expect(wrong.total).toBe(peso(1000));
    expect(validateReceipt({ ...grocery, total: undefined }).ok).toBe(false);
  });

  it('8. duplicate receipt scans do not create duplicate expenses', () => {
    const c = ctx();
    const first = recordReceipt(baseState(), input(), c);
    const sameImage = recordReceipt(first.state, input({ idempotencyKey: 'scan-2' }), c);
    const sameRef = recordReceipt(first.state, input({ idempotencyKey: 'scan-3', imageHash: 'other-photo' }), c);
    const retry = recordReceipt(first.state, input({ imageHash: undefined, extraction: { ...grocery, reference: undefined } }), c);
    expect(sameImage.kind).toBe('duplicate');
    expect(sameRef.kind).toBe('duplicate');
    expect(retry.kind).toBe('duplicate');
    expect(retry.state.transactions).toHaveLength(1);
  });

  it('9. correcting an estimated purchase with its receipt does not deduct twice', () => {
    const c = ctx();
    let s = saveAssessment(baseState(), {
      id: 'a1', createdAt: '', productName: 'Groceries', merchant: 'Demo Mart', categoryId: 'groceries',
      unitPrice: peso(950), quantity: 1, priceSource: 'ai_estimate', isMock: true, outcome: 'pending',
    });
    const est = confirmAssessmentPurchase(s, 'a1', { accountId: 'gcash', date: '2026-12-10' }, c);
    s = est.state;
    const fp = { merchant: 'Demo Mart', date: '2026-12-10', total: peso(1000) };
    expect(findEstimatedMatches(fp, s.transactions).map((t) => t.id)).toEqual([est.transaction.id]);
    const res = applyReceiptToEstimate(s, est.transaction.id, { extraction: grocery, imageHash: 'h', fallbackCategoryId: 'other', isMock: true }, c);
    if (res.kind !== 'created') throw new Error(res.kind);
    expect(res.state.transactions).toHaveLength(1);
    expect(res.transaction.amount).toBe(peso(1000));
    expect(res.transaction.status).toBe('confirmed');
    expect(displayBalance(res.state.accounts[1]!, res.state.transactions)).toBe(peso(7000));
  });

  it('22. failed scans (invalid extraction) do not modify balances', () => {
    const s = baseState();
    const r = recordReceipt(s, input({ extraction: { ...grocery, total: undefined, lines: [] } }), ctx());
    expect(r.kind).toBe('invalid');
    expect(r.state).toBe(s);
  });

  it('auto-logging requires every safety condition', () => {
    const s = baseState();
    const prefs = { autoLogReceipts: true, minConfidence: 0.9 };
    expect(autoLogEligibility(s, grocery, prefs, { accountId: 'gcash', imageHash: 'x' }).ok).toBe(true);
    expect(autoLogEligibility(s, { ...grocery, confidence: 0.5 }, prefs, { accountId: 'gcash' }).reasons).toContain('Low extraction confidence');
    expect(autoLogEligibility(s, grocery, { ...prefs, autoLogReceipts: false }, { accountId: 'gcash' }).ok).toBe(false);
    expect(autoLogEligibility(s, { ...grocery, currency: 'USD' }, prefs, { accountId: 'gcash' }).ok).toBe(false);
    expect(autoLogEligibility(s, { ...grocery, date: undefined }, prefs, { accountId: 'gcash' }).ok).toBe(false);
    expect(autoLogEligibility(s, grocery, prefs, {}).ok).toBe(false);
    const logged = recordReceipt(s, input(), ctx());
    expect(autoLogEligibility(logged.state, grocery, prefs, { accountId: 'gcash', imageHash: 'hash-1' }).reasons).toContain('Already recorded');
  });

  it('28. automatic receipt logging can be undone', () => {
    const s = baseState();
    const r = recordReceipt(s, input({ autoLogged: true }), ctx());
    if (r.kind !== 'created') throw new Error(r.kind);
    expect(r.receipt.autoLogged).toBe(true);
    const undone = deleteTransaction(r.state, r.transaction.id);
    expect(undone.transactions).toHaveLength(0);
    expect(undone.receipts).toHaveLength(0);
    expect(displayBalance(undone.accounts[1]!, undone.transactions)).toBe(peso(8000));
  });
});

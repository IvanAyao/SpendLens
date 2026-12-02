/**
 * Financial commands: pure state transitions (state in → new state out).
 * The local store (Phase 1) and the Supabase RPCs (Phase 2) implement the same
 * rules; these functions are the executable specification.
 *
 * Every command that creates a transaction is idempotent: the same
 * idempotency key returns the existing transaction instead of a new one.
 */
import { findEstimatedMatches, findExactDuplicateReceipt, findProbableDuplicates } from './duplicates';
import { validateContribution } from './goals';
import { balancesById, validateTransaction } from './ledger';
import { isSupportedCurrency, multiply, type Minor } from './money';
import { isEstimatedSource } from './pricing';
import { allocateReceipt, validateReceipt } from './receipts';
import type {
  AssessmentOutcome,
  FinanceState,
  GoalContribution,
  ID,
  PurchaseAssessment,
  Receipt,
  ReceiptExtraction,
  Transaction,
} from './types';

export interface CommandContext {
  newId: () => ID;
  /** Current instant, ISO UTC. */
  now: string;
}

export class CommandError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CommandError';
  }
}

export type TransactionDraft = Omit<Transaction, 'id' | 'createdAt'>;

export interface TxResult {
  state: FinanceState;
  transaction: Transaction;
  /** False when an existing transaction was returned for the same key. */
  created: boolean;
}

export function addTransaction(state: FinanceState, draft: TransactionDraft, ctx: CommandContext): TxResult {
  const existing = state.transactions.find((t) => t.idempotencyKey === draft.idempotencyKey);
  if (existing) return { state, transaction: existing, created: false };
  const tx: Transaction = { ...draft, id: ctx.newId(), createdAt: ctx.now };
  validateTransaction(tx, state.accounts, state.workspace);
  return { state: { ...state, transactions: [...state.transactions, tx] }, transaction: tx, created: true };
}

export function updateTransaction(
  state: FinanceState,
  id: ID,
  patch: Partial<Omit<Transaction, 'id' | 'createdAt' | 'idempotencyKey'>>,
): FinanceState {
  const current = state.transactions.find((t) => t.id === id);
  if (!current) throw new CommandError('Transaction not found');
  const next: Transaction = { ...current, ...patch };
  // Keep a single-category allocation in step with an edited amount.
  if (patch.amount !== undefined && !patch.allocations && current.allocations.length === 1) {
    next.allocations = [{ ...(current.allocations[0] as Transaction['allocations'][number]), amount: patch.amount }];
  }
  validateTransaction(next, state.accounts, state.workspace);
  return { ...state, transactions: state.transactions.map((t) => (t.id === id ? next : t)) };
}

/** Deletes a transaction and unlinks everything that pointed to it. Balances follow automatically. */
export function deleteTransaction(state: FinanceState, id: ID): FinanceState {
  if (!state.transactions.some((t) => t.id === id)) return state;
  return {
    ...state,
    transactions: state.transactions.filter((t) => t.id !== id),
    billOccurrences: state.billOccurrences.map((o) =>
      o.transactionId === id ? { ...o, status: 'upcoming', transactionId: undefined } : o,
    ),
    assessments: state.assessments.map((a) =>
      a.convertedTransactionId === id ? { ...a, outcome: 'pending', convertedTransactionId: undefined } : a,
    ),
    receipts: state.receipts.filter((r) => r.transactionId !== id),
    goalContributions: state.goalContributions.filter((c) => c.transactionId !== id),
  };
}

/* --------------------------- Purchase assessments ------------------------- */

/** Saves an assessment. Never creates a transaction or changes a balance. */
export function saveAssessment(state: FinanceState, assessment: PurchaseAssessment): FinanceState {
  const others = state.assessments.filter((a) => a.id !== assessment.id);
  return { ...state, assessments: [...others, assessment] };
}

export function setAssessmentOutcome(
  state: FinanceState,
  id: ID,
  outcome: Exclude<AssessmentOutcome, 'purchased'>,
): FinanceState {
  return {
    ...state,
    assessments: state.assessments.map((a) =>
      a.id === id && !a.convertedTransactionId ? { ...a, outcome } : a,
    ),
  };
}

export const assessmentIdempotencyKey = (assessmentId: ID) => `assessment:${assessmentId}`;

/**
 * Converts an assessment into exactly one expense, after the user confirms the
 * purchase happened. Repeated or concurrent calls return the same transaction:
 * the key is derived from the assessment, not from the caller.
 */
export function confirmAssessmentPurchase(
  state: FinanceState,
  assessmentId: ID,
  opts: { accountId: ID; date: string },
  ctx: CommandContext,
): TxResult {
  const a = state.assessments.find((x) => x.id === assessmentId);
  if (!a) throw new CommandError('Assessment not found');
  if (a.convertedTransactionId) {
    const tx = state.transactions.find((t) => t.id === a.convertedTransactionId);
    if (tx) return { state, transaction: tx, created: false };
  }
  const amount = multiply(a.unitPrice, a.quantity);
  const result = addTransaction(
    state,
    {
      idempotencyKey: assessmentIdempotencyKey(a.id),
      type: 'expense',
      amount,
      currency: state.workspace.currency,
      accountId: opts.accountId,
      date: opts.date,
      merchant: a.merchant,
      productName: a.quantity > 1 ? `${a.productName} × ${a.quantity}` : a.productName,
      allocations: [{ categoryId: a.categoryId, amount }],
      priceSource: a.priceSource,
      status: isEstimatedSource(a.priceSource) ? 'estimated' : 'confirmed',
      assessmentId: a.id,
      imageUri: a.imageUri,
      tags: a.isMock ? ['mock-ai'] : [],
    },
    ctx,
  );
  return {
    ...result,
    state: {
      ...result.state,
      assessments: result.state.assessments.map((x) =>
        x.id === a.id ? { ...x, outcome: 'purchased', convertedTransactionId: result.transaction.id } : x,
      ),
    },
  };
}

/* --------------------------------- Receipts -------------------------------- */

export interface ReceiptInput {
  extraction: ReceiptExtraction;
  accountId: ID;
  date: string;
  imageHash?: string;
  fallbackCategoryId: ID;
  isMock: boolean;
  autoLogged?: boolean;
  idempotencyKey: string;
}

export type ReceiptResult =
  | { kind: 'created'; state: FinanceState; transaction: Transaction; receipt: Receipt }
  | { kind: 'duplicate'; state: FinanceState; receipt: Receipt }
  | { kind: 'invalid'; state: FinanceState; issues: string[] };

export function recordReceipt(state: FinanceState, input: ReceiptInput, ctx: CommandContext): ReceiptResult {
  const v = validateReceipt(input.extraction);
  if (v.total === null || v.total <= 0) return { kind: 'invalid', state, issues: v.issues };
  const dup = findExactDuplicateReceipt(
    {
      reference: input.extraction.reference,
      imageHash: input.imageHash,
      merchant: input.extraction.merchant,
      date: input.extraction.date,
      total: v.total,
    },
    state.receipts,
  );
  if (dup) return { kind: 'duplicate', state, receipt: dup };

  const receiptId = ctx.newId();
  const allocations = allocateReceipt(input.extraction, v.total, input.fallbackCategoryId);
  const res = addTransaction(
    state,
    {
      idempotencyKey: input.idempotencyKey,
      type: 'expense',
      amount: v.total,
      currency: input.extraction.currency,
      accountId: input.accountId,
      date: input.extraction.date ?? input.date,
      merchant: input.extraction.merchant,
      allocations,
      priceSource: 'receipt',
      status: 'confirmed',
      receiptId,
      tags: input.isMock ? ['mock-ai'] : [],
    },
    ctx,
  );
  if (!res.created) {
    const existing = state.receipts.find((r) => r.transactionId === res.transaction.id);
    if (existing) return { kind: 'duplicate', state, receipt: existing };
  }
  const receipt: Receipt = {
    id: receiptId,
    transactionId: res.transaction.id,
    reference: input.extraction.reference,
    imageHash: input.imageHash,
    merchant: input.extraction.merchant,
    date: input.extraction.date,
    total: v.total,
    isMock: input.isMock,
    autoLogged: Boolean(input.autoLogged),
  };
  return {
    kind: 'created',
    state: { ...res.state, receipts: [...res.state.receipts, receipt] },
    transaction: res.transaction,
    receipt,
  };
}

/**
 * Updates an existing *estimated* transaction with the actual receipt amount.
 * The purchase is recorded once: the old estimate is replaced, not added to.
 */
export function applyReceiptToEstimate(
  state: FinanceState,
  transactionId: ID,
  input: Omit<ReceiptInput, 'idempotencyKey' | 'accountId' | 'date'>,
  ctx: CommandContext,
): ReceiptResult {
  const tx = state.transactions.find((t) => t.id === transactionId);
  if (!tx) throw new CommandError('Transaction not found');
  const v = validateReceipt(input.extraction);
  if (v.total === null || v.total <= 0) return { kind: 'invalid', state, issues: v.issues };
  const dup = findExactDuplicateReceipt(
    { reference: input.extraction.reference, imageHash: input.imageHash, merchant: input.extraction.merchant, total: v.total },
    state.receipts,
  );
  if (dup) return { kind: 'duplicate', state, receipt: dup };
  const receiptId = ctx.newId();
  const fallback = tx.allocations[0]?.categoryId ?? input.fallbackCategoryId;
  const allocations = input.extraction.lines.some((l) => l.categoryId)
    ? allocateReceipt(input.extraction, v.total, fallback)
    : [{ categoryId: fallback, amount: v.total }];
  const next = updateTransaction(state, transactionId, {
    amount: v.total,
    allocations,
    status: 'confirmed',
    priceSource: 'receipt',
    receiptId,
    merchant: input.extraction.merchant ?? tx.merchant,
  });
  const updated = next.transactions.find((t) => t.id === transactionId) as Transaction;
  const receipt: Receipt = {
    id: receiptId,
    transactionId,
    reference: input.extraction.reference,
    imageHash: input.imageHash,
    merchant: input.extraction.merchant,
    date: input.extraction.date,
    total: v.total,
    isMock: input.isMock,
    autoLogged: false,
  };
  return { kind: 'created', state: { ...next, receipts: [...next.receipts, receipt] }, transaction: updated, receipt };
}

export interface AutoLogPrefs {
  autoLogReceipts: boolean;
  minConfidence: number;
}

/** All conditions that must hold before a receipt is saved without review. */
export function autoLogEligibility(
  state: FinanceState,
  extraction: ReceiptExtraction,
  prefs: AutoLogPrefs,
  opts: { accountId?: ID; imageHash?: string; fallbackCategoryId?: ID },
): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!prefs.autoLogReceipts) reasons.push('Automatic logging is off');
  const v = validateReceipt(extraction);
  if (v.total === null || v.total <= 0) reasons.push('No valid amount');
  if (!isSupportedCurrency(extraction.currency) || extraction.currency !== state.workspace.currency) {
    reasons.push('Unsupported currency');
  }
  if (!extraction.date) reasons.push('No valid date');
  if (!v.ok) reasons.push('Receipt totals do not reconcile');
  if (extraction.confidence < prefs.minConfidence) reasons.push('Low extraction confidence');
  if (!opts.accountId || !state.accounts.some((a) => a.id === opts.accountId)) reasons.push('No payment account');
  if (!opts.fallbackCategoryId && extraction.lines.some((l) => !l.categoryId)) reasons.push('Missing category');
  if (v.total !== null) {
    const fp = { reference: extraction.reference, imageHash: opts.imageHash, merchant: extraction.merchant, date: extraction.date, total: v.total };
    if (findExactDuplicateReceipt(fp, state.receipts)) reasons.push('Already recorded');
    if (findProbableDuplicates(fp, state.transactions).length) reasons.push('Possible duplicate');
    if (findEstimatedMatches(fp, state.transactions).length) reasons.push('May match an estimated purchase');
  }
  return { ok: reasons.length === 0, reasons };
}

/* ------------------------------ Bills & goals ------------------------------ */

/** Links a transaction to a bill occurrence and marks it paid (no new deduction). */
export function linkBillPayment(state: FinanceState, occurrenceId: ID, transactionId: ID): FinanceState {
  const tx = state.transactions.find((t) => t.id === transactionId);
  if (!tx) throw new CommandError('Transaction not found');
  const occ = state.billOccurrences.find((o) => o.id === occurrenceId);
  if (!occ) throw new CommandError('Bill not found');
  if (occ.transactionId && occ.transactionId !== transactionId) throw new CommandError('This bill is already paid');
  return {
    ...state,
    billOccurrences: state.billOccurrences.map((o) =>
      o.id === occurrenceId ? { ...o, status: 'paid', transactionId } : o,
    ),
    transactions: state.transactions.map((t) => (t.id === transactionId ? { ...t, billOccurrenceId: occurrenceId } : t)),
  };
}

/**
 * Records a bill payment as one expense and marks the occurrence paid. Idempotent per occurrence.
 * Phase 1 handles bills only; debt payments (principal transfer + interest expense) arrive in Phase 4.
 */
export function payBill(
  state: FinanceState,
  occurrenceId: ID,
  opts: { accountId: ID; date: string; amount?: Minor },
  ctx: CommandContext,
): TxResult {
  const occ = state.billOccurrences.find((o) => o.id === occurrenceId);
  if (!occ) throw new CommandError('Bill not found');
  const amount = opts.amount ?? occ.amount;
  const fallbackCat = occ.categoryId ?? state.categories.find((c) => c.id === 'other')?.id ?? 'other';
  const res = addTransaction(
    state,
    {
      idempotencyKey: `bill:${occurrenceId}`,
      type: 'expense',
      amount,
      currency: state.workspace.currency,
      accountId: opts.accountId,
      date: opts.date,
      merchant: occ.name,
      allocations: [{ categoryId: fallbackCat, amount }],
      status: 'confirmed',
      priceSource: 'manual',
      billOccurrenceId: occurrenceId,
      tags: ['bill'],
    },
    ctx,
  );
  return { ...res, state: linkBillPayment(res.state, occurrenceId, res.transaction.id) };
}

export function addGoalContribution(
  state: FinanceState,
  goalId: ID,
  amount: Minor,
  date: string,
  ctx: CommandContext,
): FinanceState {
  const goal = state.goals.find((g) => g.id === goalId);
  if (!goal) throw new CommandError('Goal not found');
  validateContribution(goal, amount, state.goals, state.goalContributions, balancesById(state.accounts, state.transactions));
  const c: GoalContribution = { id: ctx.newId(), goalId, amount, date };
  return { ...state, goalContributions: [...state.goalContributions, c] };
}

/**
 * Post-purchase feedback: compares the engine output before and after a
 * transaction and builds supportive, factual messages. Purely derived.
 */
import { formatMoney, type Minor } from './money';
import type { SafeToSpendResult } from './safeToSpend';
import type { Transaction } from './types';

export interface FeedbackItem {
  label: string;
  before: Minor | null;
  after: Minor | null;
}

export interface PostPurchaseFeedback {
  amount: Minor;
  items: FeedbackItem[];
  messages: { tone: 'good' | 'warning' | 'over'; text: string }[];
}

export function buildPostPurchaseFeedback(
  tx: Transaction,
  before: SafeToSpendResult,
  after: SafeToSpendResult,
  currency: string,
): PostPurchaseFeedback {
  const f = (m: Minor) => formatMoney(m, currency, { compact: true });
  const items: FeedbackItem[] = [
    { label: 'Left today', before: before.remainingToday, after: after.remainingToday },
    { label: 'Left this month', before: before.budget.plan ? before.budget.remainingOverall : null, after: after.budget.plan ? after.budget.remainingOverall : null },
    { label: 'Available to spend freely', before: before.discretionary, after: after.discretionary },
  ];
  const messages: PostPurchaseFeedback['messages'] = [];
  const catIds = [...new Set(tx.allocations.map((a) => a.categoryId))];
  for (const id of catIds) {
    const b = before.budget.categories.find((c) => c.categoryId === id);
    const a = after.budget.categories.find((c) => c.categoryId === id);
    if (!a || a.limit === null || a.remaining === null) continue;
    items.push({ label: `${a.name} budget left`, before: b?.remaining ?? null, after: a.remaining });
    if (a.remaining < 0) {
      messages.push({ tone: 'over', text: `You’re ${f(-a.remaining)} over your ${a.name.toLowerCase()} budget this month.` });
    } else if (a.usage !== null && a.usage >= 0.8) {
      messages.push({ tone: 'warning', text: `You’ve used ${Math.round(a.usage * 100)}% of your ${a.name.toLowerCase()} budget.` });
    }
  }
  if (after.remainingToday !== null) {
    if (after.remainingToday >= 0) {
      messages.unshift({ tone: 'good', text: `You have ${f(after.remainingToday)} left to spend today.` });
    } else {
      messages.unshift({ tone: 'over', text: `This puts you ${f(-after.remainingToday)} over today’s allowance. Tomorrow’s allowance adjusts automatically.` });
    }
  }
  if (after.budget.plan && after.budget.remainingOverall < 0 && before.budget.remainingOverall >= 0) {
    messages.push({ tone: 'over', text: `You’ve gone over your monthly budget by ${f(-after.budget.remainingOverall)}.` });
  }
  return { amount: tx.amount, items, messages };
}

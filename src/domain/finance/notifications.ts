/**
 * Budget threshold alerts. Each (scope, period, threshold) fires at most once.
 * Hypothetical pre-purchase warnings are never written to the log and never
 * share keys with actual spending alerts.
 */
import type { BudgetSummary } from './budget';
import { formatMoney } from './money';
import type { NotificationEvent } from './types';

export const DEFAULT_THRESHOLDS = [50, 80, 90, 100] as const;
/** "Over 100%" is its own threshold so it can fire after 100% exactly. */
export const OVER_LIMIT = 101;

export function thresholdKey(scope: string, period: string, threshold: number): string {
  return `actual:${scope}:${period}:${threshold}`;
}

function crossed(spent: number, limit: number, thresholds: readonly number[]): number[] {
  if (limit <= 0) return [];
  const out: number[] = [];
  for (const t of thresholds) if (spent * 100 >= limit * t) out.push(t);
  if (spent > limit) out.push(OVER_LIMIT);
  return out;
}

export function evaluateBudgetAlerts(
  summary: BudgetSummary,
  log: readonly NotificationEvent[],
  currency: string,
  nowIso: string,
  thresholds: readonly number[] = DEFAULT_THRESHOLDS,
): NotificationEvent[] {
  const sent = new Set(log.map((e) => e.key));
  const events: NotificationEvent[] = [];
  const push = (scope: string, name: string, spent: number, limit: number) => {
    // Only the highest newly crossed threshold produces a notification, but all crossed keys are recorded.
    const hits = crossed(spent, limit, thresholds).filter((t) => !sent.has(thresholdKey(scope, summary.month, t)));
    if (hits.length === 0) return;
    const top = Math.max(...hits);
    for (const t of hits) {
      const key = thresholdKey(scope, summary.month, t);
      sent.add(key);
      const isTop = t === top;
      events.push({
        key,
        kind: 'actual',
        title: isTop ? (t === OVER_LIMIT ? `${name} budget exceeded` : `${t}% of ${name} budget used`) : '',
        body: isTop
          ? t === OVER_LIMIT
            ? `You're ${formatMoney(spent - limit, currency)} over your ${name.toLowerCase()} budget this month.`
            : `You've used ${t}% of your ${name.toLowerCase()} budget this month.`
          : '',
        createdAt: nowIso,
      });
    }
  };
  if (summary.plan) push('overall', 'Monthly', summary.actualSpending, summary.overallLimit + summary.rolloverIn);
  for (const c of summary.categories) {
    if (c.limit !== null) push(`category:${c.categoryId}`, c.name, c.spent, c.limit);
  }
  return events;
}

/** Only events with a title are shown; the rest are silent dedupe markers. */
export const visibleEvents = (events: readonly NotificationEvent[]) => events.filter((e) => e.title !== '');

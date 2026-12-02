/**
 * Bills and debt payments are commitments, not transactions. An occurrence
 * only affects balances once it is linked to a real transaction (paid).
 */
import { inRange, type ISODate } from './dates';
import { sum, type Minor } from './money';
import type { BillOccurrence, OccurrenceStatus } from './types';

export function occurrenceStatus(o: BillOccurrence, today: ISODate): OccurrenceStatus {
  if (o.status === 'paid' || o.status === 'skipped') return o.status;
  return o.dueDate < today ? 'overdue' : 'upcoming';
}

export function isOutstanding(o: BillOccurrence): boolean {
  return o.status === 'upcoming' && !o.transactionId;
}

/** Outstanding commitments due on or before `end` (overdue ones included). */
export function outstandingThrough(occurrences: readonly BillOccurrence[], end: ISODate): BillOccurrence[] {
  return occurrences.filter((o) => isOutstanding(o) && o.dueDate <= end);
}

export function totalOutstanding(
  occurrences: readonly BillOccurrence[],
  end: ISODate,
  kind: BillOccurrence['kind'],
): Minor {
  return sum(outstandingThrough(occurrences, end).filter((o) => o.kind === kind).map((o) => o.amount));
}

export function upcomingWithin(
  occurrences: readonly BillOccurrence[],
  start: ISODate,
  end: ISODate,
): BillOccurrence[] {
  return occurrences
    .filter((o) => o.status === 'upcoming' && inRange(o.dueDate, start, end))
    .sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
}

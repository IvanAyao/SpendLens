import { computeBudgetSummary } from '../budget';
import { addMonths, daysInMonth, toLocalDate, weekRange } from '../dates';
import { baseState, peso, tx } from './fixtures';

describe('dates and time zones (criterion 20)', () => {
  it('converts instants to local dates in the workspace time zone', () => {
    // 17:30 UTC on Nov 30 is already Dec 1 in Manila (UTC+8).
    expect(toLocalDate('2026-11-30T17:30:00Z', 'Asia/Manila')).toBe('2026-12-01');
    expect(toLocalDate('2026-11-30T17:30:00Z', 'America/New_York')).toBe('2026-11-30');
  });

  it('assigns a late-night purchase to the correct budget month', () => {
    const date = toLocalDate('2026-11-30T17:30:00Z', 'Asia/Manila');
    const s = baseState({ transactions: [tx({ type: 'expense', amount: peso(500), date })] });
    expect(computeBudgetSummary(s, '2026-12').actualSpending).toBe(peso(500));
    expect(computeBudgetSummary(s, '2026-11').actualSpending).toBe(0);
  });

  it('handles month arithmetic and weeks', () => {
    expect(daysInMonth('2028-02')).toBe(29);
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(weekRange('2026-12-10')).toEqual({ start: '2026-12-07', end: '2026-12-13' });
  });
});

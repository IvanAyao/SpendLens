import { addGoalContribution } from '../commands';
import { goalProgress, reservationsByAccount } from '../goals';
import type { Goal } from '../types';
import { baseState, ctx, peso } from './fixtures';

const g = (id: string, over: Partial<Goal> = {}): Goal => ({
  id,
  name: id,
  targetAmount: peso(12000),
  startDate: '2026-01-01',
  targetDate: '2026-12-31',
  priority: 1,
  accountId: 'gcash',
  icon: 'star',
  lifecycle: 'active',
  ...over,
});

describe('goals', () => {
  it('computes progress, required contributions and status', () => {
    const p = goalProgress(g('trip', { plannedMonthlyContribution: peso(1000) }), [{ id: 'c', goalId: 'trip', amount: peso(6000), date: '2026-06-01' }], '2026-12-10');
    expect(p.saved).toBe(peso(6000));
    expect(p.remaining).toBe(peso(6000));
    expect(p.percent).toBe(0.5);
    expect(p.requiredMonthly).toBe(peso(6000));
    expect(p.estimatedCompletion).toBe('2027-06');
    expect(p.status).toBe('behind');
    expect(goalProgress(g('x'), [{ id: 'c', goalId: 'x', amount: peso(12000), date: '2026-06-01' }], '2026-12-10').status).toBe('completed');
    expect(goalProgress(g('y', { lifecycle: 'paused' }), [], '2026-12-10').status).toBe('paused');
  });

  it('17. the same savings funds cannot back multiple goals', () => {
    const c = ctx();
    let s = baseState({ goals: [g('a'), g('b')] });
    s = addGoalContribution(s, 'a', peso(6000), '2026-12-01', c);
    expect(() => addGoalContribution(s, 'b', peso(3000), '2026-12-01', c)).toThrow(/already set aside/);
    s = addGoalContribution(s, 'b', peso(2000), '2026-12-01', c);
    expect(reservationsByAccount(s.goals, s.goalContributions).gcash).toBe(peso(8000));
  });

  it('withdrawals cannot exceed the goal balance', () => {
    const c = ctx();
    const s = addGoalContribution(baseState({ goals: [g('a')] }), 'a', peso(1000), '2026-12-01', c);
    expect(() => addGoalContribution(s, 'a', -peso(1500), '2026-12-02', c)).toThrow();
    expect(addGoalContribution(s, 'a', -peso(500), '2026-12-02', c).goalContributions).toHaveLength(2);
  });
});

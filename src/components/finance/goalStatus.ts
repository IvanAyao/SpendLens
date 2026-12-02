import type { GoalStatus } from '@/domain/finance';

export const GOAL_STATUS: Record<GoalStatus, string> = {
  on_track: 'On track',
  ahead: 'Ahead of schedule',
  behind: 'Behind schedule',
  completed: 'Completed',
  paused: 'Paused',
  no_target_date: 'No target date',
};

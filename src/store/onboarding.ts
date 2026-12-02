/**
 * Builds the initial financial workspace from onboarding answers.
 * Pure, so it is unit tested without the UI.
 */
import {
  clampDay,
  DEFAULT_CATEGORIES,
  monthStart,
  defaultIncludeInSpending,
  fiftyThirtyTwenty,
  monthKey,
  type AccountType,
  type BudgetMethod,
  type FinanceState,
  type IncomeFrequency,
  type ISODate,
  type Minor,
} from '@/domain/finance';

export type OnboardingPath = 'quick' | 'monthly' | 'complete';

export interface OnboardingAnswers {
  path: OnboardingPath;
  displayName: string;
  country: string;
  currency: string;
  timeZone: string;
  monthlyIncome?: Minor;
  incomeFrequency?: IncomeFrequency;
  budgetMethod: BudgetMethod;
  monthlyBudget: Minor;
  goal?: { name: string; target: Minor };
  accounts: { name: string; type: AccountType; openingBalance: Minor }[];
}

const perOccurrence = (monthly: Minor, f: IncomeFrequency): Minor => {
  switch (f) {
    case 'weekly':
      return Math.floor((monthly * 12) / 52);
    case 'biweekly':
      return Math.floor((monthly * 12) / 26);
    case 'semi_monthly':
      return Math.floor(monthly / 2);
    default:
      return monthly;
  }
};

export function buildInitialState(a: OnboardingAnswers, today: ISODate, newId: () => string): FinanceState {
  const month = monthKey(today);
  const categoryLimits: Record<string, Minor> = {};
  if (a.path !== 'quick' && a.budgetMethod === '50_30_20' && a.monthlyIncome) {
    const t = fiftyThirtyTwenty(a.monthlyIncome);
    categoryLimits.groceries = Math.floor(t.needs / 4);
    categoryLimits.food = Math.floor(t.wants / 3);
  }
  const savings =
    a.path !== 'quick' && a.monthlyIncome ? Math.max(0, Math.min(a.monthlyIncome - a.monthlyBudget, a.monthlyIncome)) : 0;
  const goalId = newId();
  const tracked = a.accounts.map((x) => ({
    id: newId(),
    name: x.name,
    type: x.type,
    currency: a.currency,
    openingBalance: x.openingBalance,
    archived: false,
    includeInNetWorth: true,
    includeInSpendingFunds: defaultIncludeInSpending(x.type),
  }));
  // Without accounts, purchases still need a "paid from". This one never claims a balance.
  const accounts = tracked.length
    ? tracked
    : [
        {
          id: newId(),
          name: 'Everyday spending',
          type: 'cash' as const,
          currency: a.currency,
          openingBalance: 0,
          archived: false,
          includeInNetWorth: false,
          includeInSpendingFunds: false,
        },
      ];
  const freq = a.incomeFrequency ?? 'monthly';
  return {
    workspace: { id: newId(), currency: a.currency, timeZone: a.timeZone, country: a.country },
    accounts,
    categories: DEFAULT_CATEGORIES,
    transactions: [],
    incomeSources:
      a.monthlyIncome && a.path !== 'quick'
        ? [
            {
              id: newId(),
              name: 'Take-home pay',
              kind: 'salary',
              amount: freq === 'irregular' ? a.monthlyIncome : perOccurrence(a.monthlyIncome, freq),
              currency: a.currency,
              frequency: freq,
              anchorDate: freq === 'semi_monthly' ? clampDay(month, 15) : freq === 'monthly' ? clampDay(month, 30) : monthStart(month),
              semiMonthlyDays: freq === 'semi_monthly' ? [15, 30] : undefined,
              accountId: accounts[0]?.id,
              active: true,
            },
          ]
        : [],
    budgets: [
      {
        month,
        method: a.budgetMethod,
        overallLimit: a.monthlyBudget,
        categoryLimits,
        savingsAllocation: savings,
        debtAllocation: 0,
        emergencyReserve: 0,
        rollover: false,
        allowanceMode: 'dynamic',
      },
    ],
    billOccurrences: [],
    goals: a.goal
      ? [
          {
            id: goalId,
            name: a.goal.name,
            targetAmount: a.goal.target,
            startDate: today,
            priority: 1,
            icon: 'flag',
            lifecycle: 'active',
          },
        ]
      : [],
    goalContributions: [],
    assessments: [],
    receipts: [],
    notificationLog: [],
  };
}

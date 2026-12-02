/**
 * DEMO DATA. A realistic, fictional Philippine user so every screen has
 * something to show. Dates are generated relative to "today" so the demo
 * always looks current. Nothing here is real financial data.
 */
import {
  addDays,
  addMonths,
  clampDay,
  monthStart,
  DEFAULT_CATEGORIES,
  monthKey,
  type BillOccurrence,
  type FinanceState,
  type ISODate,
  type Transaction,
} from '@/domain/finance';

/** Whole pesos to centavos (integer maths only). */
const p = (pesos: number) => pesos * 100;

export function buildDemoState(today: ISODate, timeZone = 'Asia/Manila'): FinanceState {
  const month = monthKey(today);
  const day = Number(today.slice(8, 10));
  let seq = 0;
  const t = (o: Partial<Transaction> & Pick<Transaction, 'type' | 'amount' | 'accountId' | 'date'>): Transaction => ({
    id: o.id ?? `demo-tx-${++seq}`,
    idempotencyKey: `demo-${o.id ?? seq}`,
    currency: 'PHP',
    createdAt: `${o.date}T04:00:00.000Z`,
    allocations: [],
    status: 'confirmed',
    tags: ['demo'],
    ...o,
  });
  const exp = (amount: number, cat: string, merchant: string, date: ISODate, extra: Partial<Transaction> = {}) =>
    t({
      type: 'expense',
      amount: p(amount),
      accountId: extra.accountId ?? 'gcash',
      date,
      merchant,
      allocations: [{ categoryId: cat, amount: p(amount) }],
      priceSource: 'manual',
      ...extra,
    });

  // Spending spread over the past five weeks, so this month and last month both have history.
  const ago = (n: number) => addDays(today, -n);
  const transactions: Transaction[] = [
    exp(160, 'transport', 'Grab ride', ago(0)),
    exp(185, 'coffee', 'Demo Café', ago(1)),
    exp(1240, 'groceries', 'Demo Supermart', ago(2)),
    exp(95, 'transport', 'Jeep & MRT', ago(2), { accountId: 'cash' }),
    exp(549, 'subscriptions', 'Streaming service', ago(3), { accountId: 'card' }),
    exp(320, 'food', 'Carinderia lunch', ago(4), { accountId: 'cash' }),
    exp(175, 'coffee', 'Demo Café', ago(5)),
    exp(2150, 'shopping', 'Online marketplace', ago(6), { accountId: 'card' }),
    exp(450, 'entertainment', 'Cinema', ago(8)),
    exp(210, 'coffee', 'Corner coffee', ago(9)),
    exp(680, 'food', 'Weekend dinner', ago(10)),
    exp(1890, 'groceries', 'Demo Supermart', ago(12)),
    exp(150, 'coffee', 'Demo Café', ago(14)),
    exp(390, 'food', 'Team lunch', ago(18)),
    exp(1350, 'shopping', 'Mall', ago(21), { accountId: 'card' }),
    exp(165, 'coffee', 'Demo Café', ago(23)),
    exp(1720, 'groceries', 'Demo Supermart', ago(26)),
    exp(520, 'entertainment', 'Concert ticket deposit', ago(29)),
    exp(140, 'coffee', 'Corner coffee', ago(31)),
    exp(890, 'food', 'Family dinner', ago(33)),
  ];
  // Salary arrives on the 15th and 30th; record the ones that have already happened.
  const prevMonth = addMonths(month, -1);
  const paydays = [clampDay(prevMonth, 15), clampDay(prevMonth, 30), clampDay(month, 15), clampDay(month, 30)];
  for (const pay of paydays.filter((x) => x <= today && x >= ago(40))) {
    transactions.push(t({ type: 'income', amount: p(22500), accountId: 'gcash', date: pay, merchant: 'Salary', incomeSourceId: 'salary' }));
  }
  // Rent is due on the 1st and already paid; linked to its bill so it is never deducted twice.
  const rentTx = exp(9000, 'housing', 'Rent', monthStart(month), { accountId: 'bpi', billOccurrenceId: 'bill-rent', tags: ['demo', 'bill'] });
  transactions.push(rentTx);
  transactions.push(
    t({ id: 'demo-savings-1', type: 'savings_contribution', amount: p(2000), accountId: 'gcash', toAccountId: 'savings', date: monthStart(month), merchant: 'Emergency fund top-up' }),
  );

  const bill = (id: string, name: string, amount: number, dueDay: number, categoryId: string, extra: Partial<BillOccurrence> = {}): BillOccurrence => ({
    id,
    billId: id.replace('bill-', ''),
    name,
    kind: 'bill',
    amount: p(amount),
    dueDate: clampDay(month, dueDay),
    categoryId,
    accountId: 'gcash',
    status: 'upcoming',
    ...extra,
  });

  return {
    workspace: { id: 'demo', currency: 'PHP', timeZone, country: 'PH' },
    accounts: [
      { id: 'cash', name: 'Cash wallet', type: 'cash', currency: 'PHP', openingBalance: p(2500), icon: 'wallet', color: '#16A34A', archived: false, includeInNetWorth: true, includeInSpendingFunds: true },
      { id: 'gcash', name: 'GCash', type: 'e_wallet', currency: 'PHP', openingBalance: p(14800), institution: 'GCash', icon: 'phone-portrait', color: '#2563EB', archived: false, includeInNetWorth: true, includeInSpendingFunds: true },
      { id: 'bpi', name: 'BPI Savings', type: 'checking', currency: 'PHP', openingBalance: p(28000), institution: 'BPI', icon: 'business', color: '#B91C1C', archived: false, includeInNetWorth: true, includeInSpendingFunds: true },
      { id: 'savings', name: 'Maya Savings', type: 'savings', currency: 'PHP', openingBalance: p(36000), institution: 'Maya', icon: 'trending-up', color: '#059669', archived: false, includeInNetWorth: true, includeInSpendingFunds: false },
      { id: 'card', name: 'Credit card', type: 'credit_card', currency: 'PHP', openingBalance: p(3200), institution: 'Demo Bank', icon: 'card', color: '#7C3AED', archived: false, includeInNetWorth: true, includeInSpendingFunds: false },
    ],
    categories: DEFAULT_CATEGORIES,
    transactions,
    incomeSources: [
      { id: 'salary', name: 'Salary', kind: 'salary', amount: p(22500), currency: 'PHP', frequency: 'semi_monthly', anchorDate: '2026-01-15', semiMonthlyDays: [15, 30], accountId: 'gcash', active: true },
      { id: 'freelance', name: 'Freelance design', kind: 'freelance', amount: p(6000), currency: 'PHP', frequency: 'irregular', anchorDate: '2026-01-01', accountId: 'gcash', active: true },
    ],
    budgets: [
      {
        month,
        method: 'custom',
        overallLimit: p(30000),
        categoryLimits: {
          housing: p(9000),
          utilities: p(3500),
          groceries: p(5000),
          food: p(4000),
          coffee: p(1200),
          transport: p(2000),
          shopping: p(2500),
          entertainment: p(1500),
          subscriptions: p(1200),
        },
        savingsAllocation: p(8000),
        debtAllocation: p(3000),
        emergencyReserve: p(2000),
        weeklyLimit: p(4000),
        rollover: false,
        allowanceMode: 'dynamic',
      },
    ],
    billOccurrences: [
      bill('bill-rent', 'Rent', 9000, 1, 'housing', { status: 'paid', transactionId: rentTx.id, accountId: 'bpi' }),
      bill('bill-meralco', 'Meralco electricity', 2300, 20, 'utilities'),
      bill('bill-water', 'Water', 450, 22, 'utilities'),
      bill('bill-internet', 'Home internet', 1699, 25, 'utilities'),
      bill('bill-phone', 'Mobile plan', 599, Math.min(day + 2, 28), 'subscriptions'),
    ],
    goals: [
      { id: 'goal-efund', name: 'Emergency fund', targetAmount: p(90000), startDate: '2026-03-01', targetDate: '2027-06-30', priority: 1, accountId: 'savings', plannedMonthlyContribution: p(5000), icon: 'shield-checkmark', lifecycle: 'active' },
      { id: 'goal-japan', name: 'Japan trip', targetAmount: p(60000), startDate: '2026-06-01', targetDate: '2027-04-01', priority: 2, accountId: 'gcash', plannedMonthlyContribution: p(3000), icon: 'airplane', lifecycle: 'active' },
    ],
    goalContributions: [
      { id: 'gc-1', goalId: 'goal-efund', amount: p(36000), date: '2026-10-01' },
      { id: 'gc-2', goalId: 'goal-efund', amount: p(2000), date: monthStart(month), transactionId: 'demo-savings-1' },
      { id: 'gc-3', goalId: 'goal-japan', amount: p(4500), date: '2026-11-15' },
    ],
    assessments: [],
    receipts: [],
    notificationLog: [],
  };
}

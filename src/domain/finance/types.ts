import type { ISODate, MonthKey } from './dates';
import type { Minor } from './money';

export type ID = string;

/* ----------------------------- Workspace ----------------------------- */

export interface Workspace {
  id: ID;
  /** Single base currency per workspace in the MVP. Amounts in other currencies are rejected. */
  currency: string;
  timeZone: string;
  country: string;
}

/* ------------------------------ Accounts ----------------------------- */

export type AccountType =
  | 'cash'
  | 'savings'
  | 'checking'
  | 'digital_bank'
  | 'e_wallet'
  | 'credit_card'
  | 'investment'
  | 'loan'
  | 'other_asset'
  | 'other_liability';

export type AccountClass = 'asset' | 'liability';

export interface Account {
  id: ID;
  name: string;
  type: AccountType;
  currency: string;
  /**
   * Opening balance as the user sees it: money held for assets, amount owed
   * for liabilities. Always >= 0 for liabilities.
   */
  openingBalance: Minor;
  institution?: string;
  icon?: string;
  color?: string;
  archived: boolean;
  includeInNetWorth: boolean;
  /** Counts toward "total account funds" used by safe-to-spend. */
  includeInSpendingFunds: boolean;
}

/* ---------------------------- Categories ----------------------------- */

export type CategoryKind = 'essential' | 'discretionary';

export interface Category {
  id: ID;
  name: string;
  parentId?: ID;
  icon: string;
  kind: CategoryKind;
  archived?: boolean;
}

/* ---------------------------- Transactions --------------------------- */

export type TransactionType =
  | 'income'
  | 'expense'
  | 'transfer'
  | 'refund'
  | 'adjustment'
  | 'debt_principal'
  | 'interest'
  | 'savings_contribution';

export type PriceSource =
  | 'visible_price'
  | 'user_history'
  | 'merchant_verified'
  | 'ai_estimate'
  | 'manual'
  | 'receipt';

export type AmountStatus = 'confirmed' | 'estimated';

export interface Allocation {
  categoryId: ID;
  amount: Minor;
  label?: string;
}

export interface Transaction {
  id: ID;
  /** Client-generated key; the same key never creates a second transaction. */
  idempotencyKey: string;
  type: TransactionType;
  /** Always positive, in minor units. Direction comes from `type`. */
  amount: Minor;
  currency: string;
  accountId: ID;
  /** Destination for transfer, debt_principal and savings_contribution. */
  toAccountId?: ID;
  /** For adjustment only. */
  adjustmentDirection?: 'increase' | 'decrease';
  /** Local calendar date in the workspace time zone. */
  date: ISODate;
  createdAt: string;
  merchant?: string;
  productName?: string;
  /**
   * Category split. For expense/refund/interest, allocations must sum to
   * `amount`. A single-category transaction has exactly one allocation.
   */
  allocations: Allocation[];
  priceSource?: PriceSource;
  status: AmountStatus;
  assessmentId?: ID;
  receiptId?: ID;
  billOccurrenceId?: ID;
  goalId?: ID;
  incomeSourceId?: ID;
  imageUri?: string;
  notes?: string;
  tags: string[];
}

/** A ledger posting: change in an account's net value (assets +, liabilities −). */
export interface Posting {
  transactionId: ID;
  accountId: ID;
  delta: Minor;
}

/* ------------------------------- Income ------------------------------ */

export type IncomeKind = 'salary' | 'freelance' | 'business' | 'rental' | 'bonus' | 'commission' | 'other';
export type IncomeFrequency =
  | 'one_time'
  | 'weekly'
  | 'biweekly'
  | 'semi_monthly'
  | 'monthly'
  | 'irregular';

export interface IncomeSource {
  id: ID;
  name: string;
  kind: IncomeKind;
  /** Amount per occurrence (for irregular: expected amount per month). */
  amount: Minor;
  currency: string;
  frequency: IncomeFrequency;
  /** First expected date; recurrence is anchored to it. */
  anchorDate: ISODate;
  /** For semi_monthly: the two days of month paid (default 15 and 30, clamped). */
  semiMonthlyDays?: [number, number];
  accountId?: ID;
  active: boolean;
  notes?: string;
}

/* ------------------------------- Budget ------------------------------ */

export type BudgetMethod = 'custom' | '50_30_20' | 'zero_based' | 'envelope';
export type AllowanceMode = 'dynamic' | 'reset' | 'rollover';

export interface BudgetPlan {
  month: MonthKey;
  method: BudgetMethod;
  /** Overall monthly spending budget (all expense categories, bills included). */
  overallLimit: Minor;
  categoryLimits: Record<ID, Minor>;
  savingsAllocation: Minor;
  debtAllocation: Minor;
  emergencyReserve: Minor;
  weeklyLimit?: Minor;
  rollover: boolean;
  allowanceMode: AllowanceMode;
}

/* -------------------------- Bills & commitments ----------------------- */

export type CommitmentKind = 'bill' | 'debt_payment';
export type OccurrenceStatus = 'upcoming' | 'paid' | 'skipped' | 'overdue';

export interface BillOccurrence {
  id: ID;
  billId: ID;
  name: string;
  kind: CommitmentKind;
  amount: Minor;
  dueDate: ISODate;
  categoryId?: ID;
  accountId?: ID;
  /** Stored status is only 'upcoming' | 'paid' | 'skipped'. Overdue is derived. */
  status: Exclude<OccurrenceStatus, 'overdue'>;
  transactionId?: ID;
}

/* -------------------------------- Goals ------------------------------ */

export type GoalLifecycle = 'active' | 'paused' | 'archived' | 'completed';

export interface Goal {
  id: ID;
  name: string;
  targetAmount: Minor;
  targetDate?: ISODate;
  startDate: ISODate;
  priority: number;
  /** Account where the saved money sits. Saved funds reserve this account's balance. */
  accountId?: ID;
  plannedMonthlyContribution?: Minor;
  icon: string;
  notes?: string;
  lifecycle: GoalLifecycle;
}

export interface GoalContribution {
  id: ID;
  goalId: ID;
  /** Positive = contribution, negative = withdrawal. */
  amount: Minor;
  date: ISODate;
  transactionId?: ID;
}

/* ------------------------ Purchase assessments ------------------------ */

export type AssessmentOutcome = 'pending' | 'purchased' | 'skipped' | 'saved_for_later';

export interface PurchaseAssessment {
  id: ID;
  createdAt: string;
  productName: string;
  brand?: string;
  merchant?: string;
  categoryId: ID;
  unitPrice: Minor;
  quantity: number;
  priceRange?: { low: Minor; high: Minor };
  priceSource: PriceSource;
  imageUri?: string;
  /** Mock AI data is always labelled. */
  isMock: boolean;
  outcome: AssessmentOutcome;
  /** Set exactly once, when the user confirms the purchase. */
  convertedTransactionId?: ID;
}

/* ------------------------------ Receipts ----------------------------- */

export interface ReceiptLine {
  description: string;
  quantity: number;
  unitPrice: Minor;
  lineTotal: Minor;
  categoryId?: ID;
}

export interface ReceiptExtraction {
  merchant?: string;
  date?: ISODate;
  time?: string;
  reference?: string;
  currency: string;
  lines: ReceiptLine[];
  subtotal?: Minor;
  discounts: Minor;
  taxes: Minor;
  /** Tax already included in line prices (VAT-inclusive receipts). Informational only. */
  taxIncluded?: boolean;
  serviceCharges: Minor;
  total?: Minor;
  cashTendered?: Minor;
  change?: Minor;
  paymentMethod?: string;
  /** Model-reported confidence 0..1. Not a calibrated probability. */
  confidence: number;
}

export interface Receipt {
  id: ID;
  transactionId?: ID;
  reference?: string;
  imageHash?: string;
  merchant?: string;
  date?: ISODate;
  total: Minor;
  isMock: boolean;
  autoLogged: boolean;
}

/* --------------------------- Notifications --------------------------- */

export interface NotificationEvent {
  /** Dedupe key: scope + period + threshold. */
  key: string;
  kind: 'actual' | 'hypothetical';
  title: string;
  body: string;
  createdAt: string;
}

/* ------------------------------ State -------------------------------- */

export interface FinanceState {
  workspace: Workspace;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  incomeSources: IncomeSource[];
  budgets: BudgetPlan[];
  billOccurrences: BillOccurrence[];
  goals: Goal[];
  goalContributions: GoalContribution[];
  assessments: PurchaseAssessment[];
  receipts: Receipt[];
  notificationLog: NotificationEvent[];
}

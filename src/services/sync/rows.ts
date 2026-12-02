/** Row shapes as returned by Supabase (snake_case, bigint money arrives as number or string). */
export type Num = number | string;

export interface WorkspaceRow {
  id: string;
  owner_id: string;
  currency: string;
  time_zone: string;
  country: string;
}
export interface ProfileRow {
  id: string;
  display_name: string;
  onboarding_path: 'quick' | 'monthly' | 'complete';
}
export interface PreferencesRow {
  user_id: string;
  auto_log_receipts: boolean;
  auto_log_estimated_products: boolean;
  ai_processing_consent: boolean;
  delete_images_after_analysis: boolean;
}
export interface AccountRow {
  id: string;
  workspace_id: string;
  name: string;
  type: string;
  currency: string;
  opening_balance: Num;
  institution: string | null;
  icon: string | null;
  color: string | null;
  archived: boolean;
  include_in_net_worth: boolean;
  include_in_spending_funds: boolean;
}
export interface CategoryRow {
  workspace_id: string;
  id: string;
  name: string;
  parent_id: string | null;
  icon: string;
  kind: string;
  archived: boolean;
}
export interface IncomeSourceRow {
  id: string;
  workspace_id: string;
  name: string;
  kind: string;
  amount: Num;
  currency: string;
  frequency: string;
  anchor_date: string;
  semi_monthly_days: number[] | null;
  account_id: string | null;
  active: boolean;
  notes: string | null;
}
export interface BudgetPlanRow {
  workspace_id: string;
  month: string;
  method: string;
  overall_limit: Num;
  savings_allocation: Num;
  debt_allocation: Num;
  emergency_reserve: Num;
  weekly_limit: Num | null;
  rollover: boolean;
  allowance_mode: string;
}
export interface BudgetLimitRow {
  workspace_id: string;
  month: string;
  category_id: string;
  amount: Num;
}
export interface BillOccurrenceRow {
  id: string;
  workspace_id: string;
  bill_id: string;
  name: string;
  kind: string;
  amount: Num;
  due_date: string;
  category_id: string | null;
  account_id: string | null;
  status: string;
  transaction_id: string | null;
}
export interface GoalRow {
  id: string;
  workspace_id: string;
  name: string;
  target_amount: Num;
  target_date: string | null;
  start_date: string;
  priority: number;
  account_id: string | null;
  planned_monthly_contribution: Num | null;
  icon: string;
  notes: string | null;
  lifecycle: string;
}
export interface GoalContributionRow {
  id: string;
  workspace_id: string;
  goal_id: string;
  amount: Num;
  contribution_date: string;
  transaction_id: string | null;
}
export interface AssessmentRow {
  id: string;
  workspace_id: string;
  created_at: string;
  product_name: string;
  brand: string | null;
  merchant: string | null;
  category_id: string;
  unit_price: Num;
  quantity: number;
  price_low: Num | null;
  price_high: Num | null;
  price_source: string;
  image_path: string | null;
  is_mock: boolean;
  outcome: string;
  converted_transaction_id: string | null;
}
export interface ReceiptRow {
  id: string;
  workspace_id: string;
  transaction_id: string | null;
  reference: string | null;
  image_hash: string | null;
  merchant: string | null;
  receipt_date: string | null;
  total: Num;
  is_mock: boolean;
  auto_logged: boolean;
}
export interface TransactionRow {
  id: string;
  workspace_id: string;
  idempotency_key: string;
  type: string;
  amount: Num;
  currency: string;
  account_id: string;
  to_account_id: string | null;
  adjustment_direction: string | null;
  txn_date: string;
  created_at: string;
  merchant: string | null;
  product_name: string | null;
  price_source: string | null;
  status: string;
  assessment_id: string | null;
  receipt_id: string | null;
  bill_occurrence_id: string | null;
  goal_id: string | null;
  income_source_id: string | null;
  image_path: string | null;
  notes: string | null;
  tags: string[];
}
export interface AllocationRow {
  id?: number;
  transaction_id: string;
  workspace_id: string;
  category_id: string;
  amount: Num;
  label: string | null;
}
export interface NotificationRow {
  id: string;
  workspace_id: string;
  dedupe_key: string;
  kind: string;
  title: string;
  body: string;
  created_at: string;
  read_at: string | null;
}

export interface WorkspaceSnapshot {
  workspace: WorkspaceRow;
  profile: ProfileRow | null;
  preferences: PreferencesRow | null;
  accounts: AccountRow[];
  categories: CategoryRow[];
  incomeSources: IncomeSourceRow[];
  budgetPlans: BudgetPlanRow[];
  budgetLimits: BudgetLimitRow[];
  billOccurrences: BillOccurrenceRow[];
  goals: GoalRow[];
  goalContributions: GoalContributionRow[];
  assessments: AssessmentRow[];
  receipts: ReceiptRow[];
  transactions: TransactionRow[];
  allocations: AllocationRow[];
  notifications: NotificationRow[];
}

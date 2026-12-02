-- SpendLens core schema (Phase 2).
-- Conventions: uuid keys, bigint money in minor units, timestamptz in UTC,
-- `date` for local calendar dates in the workspace time zone.
-- Balances are never stored: they are opening balance + transaction_postings.

-- gen_random_uuid() is built into Postgres 13+; no extension needed.

-- ----------------------------------------------------------------------------
-- Workspaces and profiles
-- ----------------------------------------------------------------------------
create table public.financial_workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  currency char(3) not null default 'PHP',
  time_zone text not null default 'Asia/Manila',
  country text not null default 'PH',
  created_at timestamptz not null default now()
);
create unique index financial_workspaces_one_per_owner on public.financial_workspaces (owner_id);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  onboarding_path text not null default 'quick' check (onboarding_path in ('quick', 'monthly', 'complete')),
  created_at timestamptz not null default now()
);

create table public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  auto_log_receipts boolean not null default false,
  auto_log_estimated_products boolean not null default false,
  ai_processing_consent boolean not null default false,
  delete_images_after_analysis boolean not null default true,
  quiet_hours_start time,
  quiet_hours_end time,
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- Accounts (assets and liabilities in one table)
-- ----------------------------------------------------------------------------
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.financial_workspaces (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  type text not null check (type in ('cash','savings','checking','digital_bank','e_wallet','credit_card','investment','loan','other_asset','other_liability')),
  currency char(3) not null,
  -- Money held for assets, amount owed for liabilities.
  opening_balance bigint not null default 0,
  institution text,
  icon text,
  color text,
  archived boolean not null default false,
  include_in_net_worth boolean not null default true,
  include_in_spending_funds boolean not null default true,
  created_at timestamptz not null default now(),
  check (type not in ('credit_card','loan','other_liability') or opening_balance >= 0)
);
create index accounts_workspace on public.accounts (workspace_id);

-- ----------------------------------------------------------------------------
-- Categories (stable text ids per workspace, e.g. 'food', 'coffee')
-- ----------------------------------------------------------------------------
create table public.categories (
  workspace_id uuid not null references public.financial_workspaces (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 64),
  name text not null,
  parent_id text,
  icon text not null default 'pricetag',
  kind text not null default 'discretionary' check (kind in ('essential','discretionary')),
  archived boolean not null default false,
  primary key (workspace_id, id),
  foreign key (workspace_id, parent_id) references public.categories (workspace_id, id) deferrable initially deferred,
  check (parent_id is null or parent_id <> id)
);

-- ----------------------------------------------------------------------------
-- Income
-- ----------------------------------------------------------------------------
create table public.income_sources (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.financial_workspaces (id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('salary','freelance','business','rental','bonus','commission','other')),
  amount bigint not null check (amount > 0),
  currency char(3) not null,
  frequency text not null check (frequency in ('one_time','weekly','biweekly','semi_monthly','monthly','irregular')),
  anchor_date date not null,
  semi_monthly_days int[] check (semi_monthly_days is null or array_length(semi_monthly_days, 1) = 2),
  account_id uuid references public.accounts (id) on delete set null,
  active boolean not null default true,
  notes text
);
create index income_sources_workspace on public.income_sources (workspace_id);

-- ----------------------------------------------------------------------------
-- Budgets (one plan per month; later months inherit the latest plan)
-- ----------------------------------------------------------------------------
create table public.budget_plans (
  workspace_id uuid not null references public.financial_workspaces (id) on delete cascade,
  month char(7) not null check (month ~ '^\d{4}-\d{2}$'),
  method text not null default 'custom' check (method in ('custom','50_30_20','zero_based','envelope')),
  overall_limit bigint not null check (overall_limit >= 0),
  savings_allocation bigint not null default 0 check (savings_allocation >= 0),
  debt_allocation bigint not null default 0 check (debt_allocation >= 0),
  emergency_reserve bigint not null default 0 check (emergency_reserve >= 0),
  weekly_limit bigint check (weekly_limit is null or weekly_limit > 0),
  rollover boolean not null default false,
  allowance_mode text not null default 'dynamic' check (allowance_mode in ('dynamic','reset','rollover')),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, month)
);

create table public.budget_category_limits (
  workspace_id uuid not null,
  month char(7) not null,
  category_id text not null,
  amount bigint not null check (amount > 0),
  primary key (workspace_id, month, category_id),
  foreign key (workspace_id, month) references public.budget_plans (workspace_id, month) on delete cascade,
  foreign key (workspace_id, category_id) references public.categories (workspace_id, id) deferrable initially deferred
);

-- ----------------------------------------------------------------------------
-- Bills, goals, assessments, receipts (referenced by transactions)
-- ----------------------------------------------------------------------------
create table public.bill_occurrences (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.financial_workspaces (id) on delete cascade,
  bill_id text not null,
  name text not null,
  kind text not null default 'bill' check (kind in ('bill','debt_payment')),
  amount bigint not null check (amount > 0),
  due_date date not null,
  category_id text,
  account_id uuid references public.accounts (id) on delete set null,
  status text not null default 'upcoming' check (status in ('upcoming','paid','skipped')),
  transaction_id uuid,
  -- Recurring generation can never create the same occurrence twice.
  unique (workspace_id, bill_id, due_date),
  foreign key (workspace_id, category_id) references public.categories (workspace_id, id) deferrable initially deferred
);

create table public.financial_goals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.financial_workspaces (id) on delete cascade,
  name text not null,
  target_amount bigint not null check (target_amount > 0),
  target_date date,
  start_date date not null,
  priority int not null default 1,
  account_id uuid references public.accounts (id) on delete set null,
  planned_monthly_contribution bigint check (planned_monthly_contribution is null or planned_monthly_contribution > 0),
  icon text not null default 'flag',
  notes text,
  lifecycle text not null default 'active' check (lifecycle in ('active','paused','archived','completed'))
);

create table public.purchase_assessments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.financial_workspaces (id) on delete cascade,
  created_at timestamptz not null default now(),
  product_name text not null,
  brand text,
  merchant text,
  category_id text not null,
  unit_price bigint not null check (unit_price > 0),
  quantity int not null default 1 check (quantity > 0),
  price_low bigint,
  price_high bigint,
  price_source text not null check (price_source in ('visible_price','user_history','merchant_verified','ai_estimate','manual','receipt')),
  image_path text,
  is_mock boolean not null default false,
  outcome text not null default 'pending' check (outcome in ('pending','purchased','skipped','saved_for_later')),
  converted_transaction_id uuid,
  foreign key (workspace_id, category_id) references public.categories (workspace_id, id) deferrable initially deferred,
  check (price_low is null or price_high is null or price_low <= price_high)
);

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.financial_workspaces (id) on delete cascade,
  transaction_id uuid,
  reference text,
  image_hash text,
  merchant text,
  receipt_date date,
  total bigint not null check (total > 0),
  is_mock boolean not null default false,
  auto_logged boolean not null default false,
  created_at timestamptz not null default now()
);
-- The same photo can only ever be recorded once per workspace.
create unique index receipts_unique_image on public.receipts (workspace_id, image_hash) where image_hash is not null;
create index receipts_reference on public.receipts (workspace_id, lower(reference), lower(merchant)) where reference is not null;

-- ----------------------------------------------------------------------------
-- Transactions, allocations, postings
-- ----------------------------------------------------------------------------
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.financial_workspaces (id) on delete cascade,
  idempotency_key text not null check (char_length(idempotency_key) between 1 and 200),
  type text not null check (type in ('income','expense','transfer','refund','adjustment','debt_principal','interest','savings_contribution')),
  amount bigint not null check (amount > 0),
  currency char(3) not null,
  account_id uuid not null references public.accounts (id),
  to_account_id uuid references public.accounts (id),
  adjustment_direction text check (adjustment_direction in ('increase','decrease')),
  txn_date date not null,
  created_at timestamptz not null default now(),
  merchant text,
  product_name text,
  price_source text check (price_source in ('visible_price','user_history','merchant_verified','ai_estimate','manual','receipt')),
  status text not null default 'confirmed' check (status in ('confirmed','estimated')),
  assessment_id uuid references public.purchase_assessments (id) on delete set null,
  receipt_id uuid references public.receipts (id) on delete set null,
  bill_occurrence_id uuid references public.bill_occurrences (id) on delete set null,
  goal_id uuid references public.financial_goals (id) on delete set null,
  income_source_id uuid references public.income_sources (id) on delete set null,
  image_path text,
  notes text,
  tags text[] not null default '{}',
  -- Retries, double taps and concurrent requests can never create a second row.
  unique (workspace_id, idempotency_key),
  check (to_account_id is null or to_account_id <> account_id),
  check (type not in ('transfer','debt_principal','savings_contribution') or to_account_id is not null),
  check (type <> 'adjustment' or adjustment_direction is not null)
);
-- One transaction per confirmed assessment and per paid bill occurrence.
create unique index transactions_one_per_assessment on public.transactions (assessment_id) where assessment_id is not null;
create unique index transactions_one_per_bill on public.transactions (bill_occurrence_id) where bill_occurrence_id is not null;
create index transactions_workspace_date on public.transactions (workspace_id, txn_date desc);

create table public.transaction_allocations (
  id bigint generated always as identity primary key,
  transaction_id uuid not null references public.transactions (id) on delete cascade,
  workspace_id uuid not null,
  category_id text not null,
  amount bigint not null,
  label text,
  foreign key (workspace_id, category_id) references public.categories (workspace_id, id) deferrable initially deferred
);

-- Written only by the ledger functions. delta = change in net value (assets +, liabilities -).
create table public.transaction_postings (
  transaction_id uuid not null references public.transactions (id) on delete cascade,
  workspace_id uuid not null,
  account_id uuid not null references public.accounts (id),
  delta bigint not null,
  primary key (transaction_id, account_id)
);
create index postings_account on public.transaction_postings (account_id);
create index postings_transaction on public.transaction_postings (transaction_id);
create index allocations_transaction on public.transaction_allocations (transaction_id);
create index allocations_workspace on public.transaction_allocations (workspace_id);
create index bill_occurrences_workspace on public.bill_occurrences (workspace_id, due_date);
create index financial_goals_workspace on public.financial_goals (workspace_id);
create index assessments_workspace on public.purchase_assessments (workspace_id, created_at desc);

alter table public.bill_occurrences add constraint bill_occurrences_transaction_fk foreign key (transaction_id) references public.transactions (id) on delete set null;
alter table public.purchase_assessments add constraint assessments_transaction_fk foreign key (converted_transaction_id) references public.transactions (id) on delete set null;
alter table public.receipts add constraint receipts_transaction_fk foreign key (transaction_id) references public.transactions (id) on delete cascade;

create table public.goal_contributions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.financial_workspaces (id) on delete cascade,
  goal_id uuid not null references public.financial_goals (id) on delete cascade,
  amount bigint not null check (amount <> 0),
  contribution_date date not null,
  transaction_id uuid references public.transactions (id) on delete cascade
);

-- ----------------------------------------------------------------------------
-- Notifications and AI usage
-- ----------------------------------------------------------------------------
create table public.notification_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.financial_workspaces (id) on delete cascade,
  dedupe_key text not null,
  kind text not null check (kind in ('actual','hypothetical')),
  title text not null default '',
  body text not null default '',
  created_at timestamptz not null default now(),
  read_at timestamptz,
  -- Each threshold fires once per budget period.
  unique (workspace_id, dedupe_key)
);

create table public.ai_usage_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('product_scan','receipt_scan','assistant')),
  model text,
  request_hash text,
  status text not null check (status in ('ok','failed','rejected')),
  created_at timestamptz not null default now()
);
create index ai_usage_user_month on public.ai_usage_records (user_id, created_at);

create table public.ai_scan_results (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.financial_workspaces (id) on delete cascade,
  kind text not null check (kind in ('product','receipt')),
  image_hash text,
  result jsonb not null,
  is_mock boolean not null default false,
  created_at timestamptz not null default now()
);

create index goal_contributions_goal on public.goal_contributions (goal_id);

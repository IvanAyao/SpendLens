-- Explicit Data API privileges. Newer Supabase projects no longer grant
-- select/insert/update/delete on new public tables to the API roles by
-- default, so grant exactly what the app needs. RLS still decides which rows.

-- User-editable tables: full CRUD (rows limited by RLS to the user's workspace).
grant select, insert, update, delete on
  public.financial_workspaces, public.profiles, public.user_preferences, public.accounts, public.categories,
  public.income_sources, public.budget_plans, public.budget_category_limits, public.bill_occurrences,
  public.financial_goals, public.purchase_assessments, public.notification_events
to authenticated;

-- Ledger tables: read only. Writes happen only inside the ledger functions.
grant select on
  public.transactions, public.transaction_allocations, public.transaction_postings, public.receipts,
  public.goal_contributions, public.ai_scan_results, public.ai_usage_records, public.account_balances
to authenticated;

-- TRUNCATE ignores Row Level Security, so no API role may ever have it.
revoke truncate on all tables in schema public from anon, authenticated;
revoke all on all tables in schema public from anon;

-- Row Level Security. Every financial row belongs to a workspace, and a
-- workspace belongs to exactly one user. Ledger tables are read-only to
-- clients: they change only through the security-definer functions in the
-- ledger migration, which validate every write.

create or replace function public.owns_workspace(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.financial_workspaces w
    where w.id = ws and w.owner_id = auth.uid()
  );
$$;

-- Accounts referenced from other tables must belong to the same workspace.
create or replace function public.assert_account_in_workspace()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.account_id is not null and not exists (
    select 1 from public.accounts a where a.id = new.account_id and a.workspace_id = new.workspace_id
  ) then
    raise exception 'Account does not belong to this workspace' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger income_sources_account_ws before insert or update on public.income_sources
  for each row execute function public.assert_account_in_workspace();
create trigger bill_occurrences_account_ws before insert or update on public.bill_occurrences
  for each row execute function public.assert_account_in_workspace();
create trigger financial_goals_account_ws before insert or update on public.financial_goals
  for each row execute function public.assert_account_in_workspace();

alter table public.financial_workspaces enable row level security;
alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.income_sources enable row level security;
alter table public.budget_plans enable row level security;
alter table public.budget_category_limits enable row level security;
alter table public.bill_occurrences enable row level security;
alter table public.financial_goals enable row level security;
alter table public.purchase_assessments enable row level security;
alter table public.receipts enable row level security;
alter table public.transactions enable row level security;
alter table public.transaction_allocations enable row level security;
alter table public.transaction_postings enable row level security;
alter table public.goal_contributions enable row level security;
alter table public.notification_events enable row level security;
alter table public.ai_usage_records enable row level security;
alter table public.ai_scan_results enable row level security;

-- Own workspace / profile / preferences
create policy workspaces_own on public.financial_workspaces for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy profiles_own on public.profiles for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy preferences_own on public.user_preferences for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Plain user-editable data: full access within the user's workspace.
create policy accounts_ws on public.accounts for all to authenticated
  using (public.owns_workspace(workspace_id)) with check (public.owns_workspace(workspace_id));
create policy categories_ws on public.categories for all to authenticated
  using (public.owns_workspace(workspace_id)) with check (public.owns_workspace(workspace_id));
create policy income_ws on public.income_sources for all to authenticated
  using (public.owns_workspace(workspace_id)) with check (public.owns_workspace(workspace_id));
create policy budgets_ws on public.budget_plans for all to authenticated
  using (public.owns_workspace(workspace_id)) with check (public.owns_workspace(workspace_id));
create policy budget_limits_ws on public.budget_category_limits for all to authenticated
  using (public.owns_workspace(workspace_id)) with check (public.owns_workspace(workspace_id));
create policy bills_ws on public.bill_occurrences for all to authenticated
  using (public.owns_workspace(workspace_id)) with check (public.owns_workspace(workspace_id));
create policy goals_ws on public.financial_goals for all to authenticated
  using (public.owns_workspace(workspace_id)) with check (public.owns_workspace(workspace_id));
create policy assessments_ws on public.purchase_assessments for all to authenticated
  using (public.owns_workspace(workspace_id)) with check (public.owns_workspace(workspace_id));
create policy notifications_ws on public.notification_events for all to authenticated
  using (public.owns_workspace(workspace_id)) with check (public.owns_workspace(workspace_id));

-- Ledger tables: read-only for clients.
create policy transactions_read on public.transactions for select to authenticated using (public.owns_workspace(workspace_id));
create policy allocations_read on public.transaction_allocations for select to authenticated using (public.owns_workspace(workspace_id));
create policy postings_read on public.transaction_postings for select to authenticated using (public.owns_workspace(workspace_id));
create policy receipts_read on public.receipts for select to authenticated using (public.owns_workspace(workspace_id));
create policy contributions_read on public.goal_contributions for select to authenticated using (public.owns_workspace(workspace_id));
create policy scan_results_read on public.ai_scan_results for select to authenticated using (public.owns_workspace(workspace_id));
create policy ai_usage_read on public.ai_usage_records for select to authenticated using (user_id = (select auth.uid()));

revoke insert, update, delete on public.transactions, public.transaction_allocations, public.transaction_postings,
  public.receipts, public.goal_contributions, public.ai_scan_results, public.ai_usage_records from anon, authenticated;
-- The conversion link on an assessment is set only by confirm_assessment_purchase.
-- Only confirm_assessment_purchase / delete_transaction may link an assessment to a
-- transaction or mark it purchased. A trigger (not column grants) enforces this,
-- because Supabase's table-level grants would override a column-level revoke.
create or replace function public.protect_assessment_link()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      if new.converted_transaction_id is not null or new.outcome = 'purchased' then
        raise exception 'permission denied: use confirm_assessment_purchase' using errcode = '42501';
      end if;
    else
      -- Client edits never touch the purchase link. Ignoring (not rejecting) them
      -- keeps a retried upsert of an assessment that was bought meanwhile harmless.
      new.converted_transaction_id := old.converted_transaction_id;
      if old.outcome = 'purchased' or new.outcome = 'purchased' then
        new.outcome := old.outcome;
      end if;
    end if;
  end if;
  return new;
end;
$$;

create trigger purchase_assessments_protect_link
before insert or update on public.purchase_assessments
for each row execute function public.protect_assessment_link();
revoke all on all tables in schema public from anon;

-- Balances derived from the ledger. security_invoker makes RLS apply to the caller.
create view public.account_balances
with (security_invoker = true)
as
select
  a.id as account_id,
  a.workspace_id,
  (case when a.type in ('credit_card','loan','other_liability') then -a.opening_balance else a.opening_balance end)
    + coalesce(sum(p.delta), 0) as net_value,
  case when a.type in ('credit_card','loan','other_liability')
    then a.opening_balance - coalesce(sum(p.delta), 0)
    else a.opening_balance + coalesce(sum(p.delta), 0)
  end as display_balance
from public.accounts a
left join public.transaction_postings p on p.account_id = a.id
group by a.id;

grant select on public.account_balances to authenticated;
revoke all on public.account_balances from anon;

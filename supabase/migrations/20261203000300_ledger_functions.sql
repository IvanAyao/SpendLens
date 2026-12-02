-- Ledger functions. These are the only way to write transactions, postings,
-- receipts and goal contributions. They mirror src/domain/finance/commands.ts:
-- same validation, same posting rules, same idempotency.
-- Client-generated UUIDs are accepted so the app's local cache and the
-- database share ids.

create or replace function public.require_workspace(ws uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.owns_workspace(ws) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.is_liability(account_type text)
returns boolean
language sql
immutable
set search_path = ''
as $$ select account_type in ('credit_card', 'loan', 'other_liability') $$;

-- Rebuilds postings for one transaction from its type (net value: assets +, liabilities -).
create or replace function public.write_postings(p_tx public.transactions)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.transaction_postings where transaction_id = p_tx.id;
  if p_tx.type in ('income', 'refund') then
    insert into public.transaction_postings values (p_tx.id, p_tx.workspace_id, p_tx.account_id, p_tx.amount);
  elsif p_tx.type in ('expense', 'interest') then
    insert into public.transaction_postings values (p_tx.id, p_tx.workspace_id, p_tx.account_id, -p_tx.amount);
  elsif p_tx.type in ('transfer', 'debt_principal', 'savings_contribution') then
    insert into public.transaction_postings values
      (p_tx.id, p_tx.workspace_id, p_tx.account_id, -p_tx.amount),
      (p_tx.id, p_tx.workspace_id, p_tx.to_account_id, p_tx.amount);
  elsif p_tx.type = 'adjustment' then
    insert into public.transaction_postings values
      (p_tx.id, p_tx.workspace_id, p_tx.account_id, case when p_tx.adjustment_direction = 'decrease' then -p_tx.amount else p_tx.amount end);
  end if;
end;
$$;

-- Same rules as validateTransaction() in src/domain/finance/ledger.ts.
create or replace function public.validate_transaction(p_tx public.transactions, p_allocations jsonb)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  ws public.financial_workspaces;
  from_acct public.accounts;
  to_acct public.accounts;
  alloc_sum bigint;
begin
  select * into ws from public.financial_workspaces where id = p_tx.workspace_id;
  if p_tx.amount is null or p_tx.amount <= 0 then
    raise exception 'Amount must be greater than zero' using errcode = '22023';
  end if;
  if p_tx.currency <> ws.currency then
    raise exception 'Currency % does not match workspace currency %', p_tx.currency, ws.currency using errcode = '22023';
  end if;
  select * into from_acct from public.accounts where id = p_tx.account_id and workspace_id = p_tx.workspace_id;
  if from_acct.id is null then
    raise exception 'Unknown account' using errcode = '22023';
  end if;
  if p_tx.type in ('transfer', 'debt_principal', 'savings_contribution') then
    select * into to_acct from public.accounts where id = p_tx.to_account_id and workspace_id = p_tx.workspace_id;
    if to_acct.id is null then
      raise exception 'Unknown destination account' using errcode = '22023';
    end if;
    if p_tx.type = 'debt_principal' and not public.is_liability(to_acct.type) then
      raise exception 'Debt principal repayments must go to a liability account' using errcode = '22023';
    end if;
  elsif p_tx.to_account_id is not null then
    raise exception 'Only transfers have a destination account' using errcode = '22023';
  end if;
  if p_tx.type = 'income' and public.is_liability(from_acct.type) then
    raise exception 'Income must be received into an asset account' using errcode = '22023';
  end if;
  if p_tx.type in ('expense', 'refund', 'interest') then
    if p_allocations is null or jsonb_array_length(p_allocations) = 0 then
      raise exception '% requires a category', p_tx.type using errcode = '22023';
    end if;
    select coalesce(sum((a ->> 'amount')::bigint), 0) into alloc_sum from jsonb_array_elements(p_allocations) a;
    if alloc_sum <> p_tx.amount then
      raise exception 'Category allocations must add up to the transaction amount' using errcode = '22023';
    end if;
  elsif p_allocations is not null and jsonb_array_length(p_allocations) > 0 then
    raise exception 'Only expenses, refunds and interest have categories' using errcode = '22023';
  end if;
end;
$$;

create or replace function public.write_allocations(p_tx public.transactions, p_allocations jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.transaction_allocations where transaction_id = p_tx.id;
  if p_allocations is not null and jsonb_array_length(p_allocations) > 0 then
    insert into public.transaction_allocations (transaction_id, workspace_id, category_id, amount, label)
    select p_tx.id, p_tx.workspace_id, a ->> 'category_id', (a ->> 'amount')::bigint, a ->> 'label'
    from jsonb_array_elements(p_allocations) a;
  end if;
end;
$$;

-- Creates one transaction. Same idempotency key -> the existing row, never a second one.
create or replace function public.create_transaction(p jsonb)
returns public.transactions
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws uuid := (p ->> 'workspace_id')::uuid;
  tx public.transactions;
begin
  perform public.require_workspace(ws);
  select * into tx from public.transactions where workspace_id = ws and idempotency_key = p ->> 'idempotency_key';
  if tx.id is not null then
    return tx;
  end if;

  tx := jsonb_populate_record(null::public.transactions, p - 'allocations');
  tx.id := coalesce(tx.id, gen_random_uuid());
  tx.created_at := coalesce(tx.created_at, now());
  tx.status := coalesce(tx.status, 'confirmed');
  tx.tags := coalesce(tx.tags, '{}');
  perform public.validate_transaction(tx, p -> 'allocations');

  insert into public.transactions select tx.*
  on conflict (workspace_id, idempotency_key) do nothing;
  if not found then
    -- A concurrent request with the same key won the race.
    select * into tx from public.transactions where workspace_id = ws and idempotency_key = p ->> 'idempotency_key';
    return tx;
  end if;
  perform public.write_allocations(tx, p -> 'allocations');
  perform public.write_postings(tx);
  return tx;
end;
$$;

-- Edits amount, date, text, status or categories. Postings are rebuilt, so balances follow.
create or replace function public.update_transaction(p_id uuid, p jsonb)
returns public.transactions
language plpgsql
security definer
set search_path = ''
as $$
declare
  tx public.transactions;
  allocations jsonb;
begin
  select * into tx from public.transactions where id = p_id for update;
  if tx.id is null then
    raise exception 'Transaction not found' using errcode = 'P0002';
  end if;
  perform public.require_workspace(tx.workspace_id);

  if p ? 'amount' then tx.amount := (p ->> 'amount')::bigint; end if;
  if p ? 'txn_date' then tx.txn_date := (p ->> 'txn_date')::date; end if;
  if p ? 'merchant' then tx.merchant := p ->> 'merchant'; end if;
  if p ? 'product_name' then tx.product_name := p ->> 'product_name'; end if;
  if p ? 'notes' then tx.notes := p ->> 'notes'; end if;
  if p ? 'status' then tx.status := p ->> 'status'; end if;
  if p ? 'price_source' then tx.price_source := p ->> 'price_source'; end if;
  if p ? 'receipt_id' then tx.receipt_id := (p ->> 'receipt_id')::uuid; end if;

  if p ? 'allocations' then
    allocations := p -> 'allocations';
  else
    select coalesce(jsonb_agg(jsonb_build_object('category_id', category_id, 'amount', amount, 'label', label)), '[]'::jsonb)
      into allocations from public.transaction_allocations where transaction_id = p_id;
    -- Keep a single-category allocation in step with an edited amount.
    if jsonb_array_length(allocations) = 1 then
      allocations := jsonb_build_array(jsonb_set(allocations -> 0, '{amount}', to_jsonb(tx.amount)));
    end if;
  end if;

  perform public.validate_transaction(tx, allocations);
  update public.transactions set
    amount = tx.amount, txn_date = tx.txn_date, merchant = tx.merchant, product_name = tx.product_name,
    notes = tx.notes, status = tx.status, price_source = tx.price_source, receipt_id = tx.receipt_id
  where id = p_id;
  perform public.write_allocations(tx, allocations);
  perform public.write_postings(tx);
  return tx;
end;
$$;

-- Deletes a transaction and unlinks what pointed to it (bill back to upcoming, assessment back to pending).
create or replace function public.delete_transaction(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  tx public.transactions;
begin
  select * into tx from public.transactions where id = p_id;
  if tx.id is null then
    return;
  end if;
  perform public.require_workspace(tx.workspace_id);
  update public.bill_occurrences set status = 'upcoming', transaction_id = null where transaction_id = p_id;
  update public.purchase_assessments set outcome = 'pending', converted_transaction_id = null where converted_transaction_id = p_id;
  delete from public.transactions where id = p_id;
end;
$$;

-- Converts an assessment into exactly one expense. Row lock + unique index make concurrent calls safe.
create or replace function public.confirm_assessment_purchase(
  p_assessment_id uuid,
  p_account_id uuid,
  p_date date,
  p_transaction_id uuid default null
)
returns public.transactions
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.purchase_assessments;
  tx public.transactions;
  total bigint;
begin
  select * into a from public.purchase_assessments where id = p_assessment_id for update;
  if a.id is null then
    raise exception 'Assessment not found' using errcode = 'P0002';
  end if;
  perform public.require_workspace(a.workspace_id);
  if a.converted_transaction_id is not null then
    select * into tx from public.transactions where id = a.converted_transaction_id;
    return tx;
  end if;
  total := a.unit_price * a.quantity;
  tx := public.create_transaction(jsonb_build_object(
    'id', coalesce(p_transaction_id, gen_random_uuid()),
    'workspace_id', a.workspace_id,
    'idempotency_key', 'assessment:' || a.id,
    'type', 'expense',
    'amount', total,
    'currency', (select currency from public.financial_workspaces where id = a.workspace_id),
    'account_id', p_account_id,
    'txn_date', p_date,
    'merchant', a.merchant,
    'product_name', case when a.quantity > 1 then a.product_name || ' × ' || a.quantity else a.product_name end,
    'price_source', a.price_source,
    'status', case when a.price_source = 'ai_estimate' then 'estimated' else 'confirmed' end,
    'assessment_id', a.id,
    'image_path', a.image_path,
    'tags', case when a.is_mock then to_jsonb(array['mock-ai']) else '[]'::jsonb end,
    'allocations', jsonb_build_array(jsonb_build_object('category_id', a.category_id, 'amount', total))
  ));
  update public.purchase_assessments set outcome = 'purchased', converted_transaction_id = tx.id where id = a.id;
  return tx;
end;
$$;

-- Records a receipt and its expense together. Exact duplicates (same photo, or same
-- reference at the same merchant) are rejected and nothing is written.
create or replace function public.record_receipt(p_receipt jsonb, p_transaction jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws uuid := (p_receipt ->> 'workspace_id')::uuid;
  dup public.receipts;
  rid uuid := coalesce((p_receipt ->> 'id')::uuid, gen_random_uuid());
  existing public.transactions;
  tx public.transactions;
begin
  perform public.require_workspace(ws);
  -- Retried request: return what the first one created.
  select * into existing from public.transactions where workspace_id = ws and idempotency_key = p_transaction ->> 'idempotency_key';
  if existing.id is not null then
    return jsonb_build_object('kind', 'duplicate', 'transaction_id', existing.id, 'receipt_id', existing.receipt_id);
  end if;
  select * into dup from public.receipts r
  where r.workspace_id = ws and (
    (p_receipt ->> 'image_hash' is not null and r.image_hash = p_receipt ->> 'image_hash')
    or (p_receipt ->> 'reference' is not null and lower(r.reference) = lower(p_receipt ->> 'reference')
        and lower(coalesce(r.merchant, '')) = lower(coalesce(p_receipt ->> 'merchant', '')))
  )
  limit 1;
  if dup.id is not null then
    return jsonb_build_object('kind', 'duplicate', 'transaction_id', dup.transaction_id, 'receipt_id', dup.id);
  end if;

  insert into public.receipts (id, workspace_id, reference, image_hash, merchant, receipt_date, total, is_mock, auto_logged)
  values (rid, ws, p_receipt ->> 'reference', p_receipt ->> 'image_hash', p_receipt ->> 'merchant',
          (p_receipt ->> 'receipt_date')::date, (p_receipt ->> 'total')::bigint,
          coalesce((p_receipt ->> 'is_mock')::boolean, false), coalesce((p_receipt ->> 'auto_logged')::boolean, false));
  tx := public.create_transaction(p_transaction || jsonb_build_object('workspace_id', ws, 'receipt_id', rid, 'type', 'expense'));
  update public.receipts set transaction_id = tx.id where id = rid;
  return jsonb_build_object('kind', 'created', 'transaction_id', tx.id, 'receipt_id', rid);
end;
$$;

-- Replaces an estimated expense's amount with the receipt's. The purchase stays one transaction.
create or replace function public.apply_receipt_to_estimate(p_transaction_id uuid, p_receipt jsonb, p_allocations jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  tx public.transactions;
  rid uuid := coalesce((p_receipt ->> 'id')::uuid, gen_random_uuid());
begin
  select * into tx from public.transactions where id = p_transaction_id for update;
  if tx.id is null then
    raise exception 'Transaction not found' using errcode = 'P0002';
  end if;
  perform public.require_workspace(tx.workspace_id);
  if exists (
    select 1 from public.receipts r where r.workspace_id = tx.workspace_id and (
      (p_receipt ->> 'image_hash' is not null and r.image_hash = p_receipt ->> 'image_hash')
      or (p_receipt ->> 'reference' is not null and lower(r.reference) = lower(p_receipt ->> 'reference')
          and lower(coalesce(r.merchant, '')) = lower(coalesce(p_receipt ->> 'merchant', '')))
    )
  ) then
    return jsonb_build_object('kind', 'duplicate', 'transaction_id', tx.id);
  end if;
  insert into public.receipts (id, workspace_id, transaction_id, reference, image_hash, merchant, receipt_date, total, is_mock)
  values (rid, tx.workspace_id, tx.id, p_receipt ->> 'reference', p_receipt ->> 'image_hash', p_receipt ->> 'merchant',
          (p_receipt ->> 'receipt_date')::date, (p_receipt ->> 'total')::bigint, coalesce((p_receipt ->> 'is_mock')::boolean, false));
  perform public.update_transaction(tx.id, jsonb_build_object(
    'amount', (p_receipt ->> 'total')::bigint,
    'allocations', p_allocations,
    'status', 'confirmed',
    'price_source', 'receipt',
    'receipt_id', rid,
    'merchant', coalesce(p_receipt ->> 'merchant', tx.merchant)
  ));
  return jsonb_build_object('kind', 'created', 'transaction_id', tx.id, 'receipt_id', rid);
end;
$$;

-- Pays a bill occurrence with one expense and marks it paid. Idempotent per occurrence.
create or replace function public.pay_bill(
  p_occurrence_id uuid,
  p_account_id uuid,
  p_date date,
  p_amount bigint default null,
  p_transaction_id uuid default null
)
returns public.transactions
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.bill_occurrences;
  tx public.transactions;
  amt bigint;
begin
  select * into o from public.bill_occurrences where id = p_occurrence_id for update;
  if o.id is null then
    raise exception 'Bill not found' using errcode = 'P0002';
  end if;
  perform public.require_workspace(o.workspace_id);
  if o.transaction_id is not null then
    select * into tx from public.transactions where id = o.transaction_id;
    return tx;
  end if;
  amt := coalesce(p_amount, o.amount);
  tx := public.create_transaction(jsonb_build_object(
    'id', coalesce(p_transaction_id, gen_random_uuid()),
    'workspace_id', o.workspace_id,
    'idempotency_key', 'bill:' || o.id,
    'type', 'expense',
    'amount', amt,
    'currency', (select currency from public.financial_workspaces where id = o.workspace_id),
    'account_id', p_account_id,
    'txn_date', p_date,
    'merchant', o.name,
    'price_source', 'manual',
    'status', 'confirmed',
    'bill_occurrence_id', o.id,
    'tags', to_jsonb(array['bill']),
    'allocations', jsonb_build_array(jsonb_build_object('category_id', coalesce(o.category_id, 'other'), 'amount', amt))
  ));
  update public.bill_occurrences set status = 'paid', transaction_id = tx.id where id = o.id;
  return tx;
end;
$$;

-- Adds or withdraws goal money. Reservations on an account can never exceed its balance,
-- so the same money cannot back two goals.
create or replace function public.add_goal_contribution(
  p_goal_id uuid,
  p_amount bigint,
  p_date date,
  p_id uuid default null
)
returns public.goal_contributions
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.financial_goals;
  saved bigint;
  reserved bigint;
  bal bigint;
  c public.goal_contributions;
begin
  select * into g from public.financial_goals where id = p_goal_id;
  if g.id is null then
    raise exception 'Goal not found' using errcode = 'P0002';
  end if;
  perform public.require_workspace(g.workspace_id);
  if p_amount is null or p_amount = 0 then
    raise exception 'Enter an amount' using errcode = '22023';
  end if;
  if p_id is not null then
    select * into c from public.goal_contributions where id = p_id;
    if c.id is not null then return c; end if;
  end if;
  select coalesce(sum(amount), 0) into saved from public.goal_contributions where goal_id = g.id;
  if saved + p_amount < 0 then
    raise exception 'You cannot withdraw more than this goal holds' using errcode = '22023';
  end if;
  if p_amount > 0 and g.account_id is not null then
    -- Serialise reservations per account.
    perform 1 from public.accounts where id = g.account_id for update;
    select coalesce(sum(greatest(s.saved, 0)), 0) into reserved
    from (
      select fg.id, coalesce(sum(gc.amount), 0) as saved
      from public.financial_goals fg
      left join public.goal_contributions gc on gc.goal_id = fg.id
      where fg.account_id = g.account_id and fg.lifecycle <> 'archived'
      group by fg.id
    ) s;
    select display_balance into bal from public.account_balances where account_id = g.account_id;
    if reserved + p_amount > coalesce(bal, 0) then
      raise exception 'Those funds are already set aside for other goals' using errcode = '22023';
    end if;
  end if;
  insert into public.goal_contributions (id, workspace_id, goal_id, amount, contribution_date)
  values (coalesce(p_id, gen_random_uuid()), g.workspace_id, g.id, p_amount, p_date)
  returning * into c;
  return c;
end;
$$;

-- Saves a month's budget plan and its category limits atomically.
create or replace function public.save_budget_plan(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws uuid := (p ->> 'workspace_id')::uuid;
  m text := p ->> 'month';
begin
  perform public.require_workspace(ws);
  insert into public.budget_plans (workspace_id, month, method, overall_limit, savings_allocation, debt_allocation,
    emergency_reserve, weekly_limit, rollover, allowance_mode, updated_at)
  values (ws, m, coalesce(p ->> 'method', 'custom'), (p ->> 'overall_limit')::bigint,
    coalesce((p ->> 'savings_allocation')::bigint, 0), coalesce((p ->> 'debt_allocation')::bigint, 0),
    coalesce((p ->> 'emergency_reserve')::bigint, 0), (p ->> 'weekly_limit')::bigint,
    coalesce((p ->> 'rollover')::boolean, false), coalesce(p ->> 'allowance_mode', 'dynamic'), now())
  on conflict (workspace_id, month) do update set
    method = excluded.method, overall_limit = excluded.overall_limit, savings_allocation = excluded.savings_allocation,
    debt_allocation = excluded.debt_allocation, emergency_reserve = excluded.emergency_reserve,
    weekly_limit = excluded.weekly_limit, rollover = excluded.rollover, allowance_mode = excluded.allowance_mode,
    updated_at = now();
  delete from public.budget_category_limits where workspace_id = ws and month = m;
  insert into public.budget_category_limits (workspace_id, month, category_id, amount)
  select ws, m, l.key, l.value::bigint
  from jsonb_each_text(coalesce(p -> 'category_limits', '{}'::jsonb)) l
  where l.value::bigint > 0;
end;
$$;

-- Creates the user's workspace and everything onboarding collected, in one transaction.
create or replace function public.bootstrap_workspace(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  ws uuid := coalesce((p ->> 'workspace_id')::uuid, gen_random_uuid());
  existing uuid;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  select id into existing from public.financial_workspaces where owner_id = uid;
  if existing is not null then
    return existing;
  end if;
  insert into public.financial_workspaces (id, owner_id, currency, time_zone, country)
  values (ws, uid, p ->> 'currency', p ->> 'time_zone', p ->> 'country');
  insert into public.profiles (id, display_name, onboarding_path)
  values (uid, coalesce(p ->> 'display_name', ''), coalesce(p ->> 'onboarding_path', 'quick'))
  on conflict (id) do update set display_name = excluded.display_name, onboarding_path = excluded.onboarding_path;
  insert into public.user_preferences (user_id) values (uid) on conflict do nothing;

  -- Parents first, then children (parent_id FK).
  insert into public.categories (workspace_id, id, name, parent_id, icon, kind)
  select ws, c ->> 'id', c ->> 'name', null, c ->> 'icon', c ->> 'kind'
  from jsonb_array_elements(coalesce(p -> 'categories', '[]')) c;
  update public.categories cat set parent_id = c ->> 'parent_id'
  from jsonb_array_elements(coalesce(p -> 'categories', '[]')) c
  where cat.workspace_id = ws and cat.id = c ->> 'id' and c ->> 'parent_id' is not null;

  insert into public.accounts (id, workspace_id, name, type, currency, opening_balance, institution, icon, color,
    archived, include_in_net_worth, include_in_spending_funds)
  select (a ->> 'id')::uuid, ws, a ->> 'name', a ->> 'type', a ->> 'currency', (a ->> 'opening_balance')::bigint,
    a ->> 'institution', a ->> 'icon', a ->> 'color', coalesce((a ->> 'archived')::boolean, false),
    coalesce((a ->> 'include_in_net_worth')::boolean, true), coalesce((a ->> 'include_in_spending_funds')::boolean, true)
  from jsonb_array_elements(coalesce(p -> 'accounts', '[]')) a;

  insert into public.income_sources (id, workspace_id, name, kind, amount, currency, frequency, anchor_date,
    semi_monthly_days, account_id, active)
  select (s ->> 'id')::uuid, ws, s ->> 'name', s ->> 'kind', (s ->> 'amount')::bigint, s ->> 'currency',
    s ->> 'frequency', (s ->> 'anchor_date')::date,
    case when s -> 'semi_monthly_days' is null or jsonb_typeof(s -> 'semi_monthly_days') = 'null' then null
         else array(select jsonb_array_elements_text(s -> 'semi_monthly_days')::int) end,
    (s ->> 'account_id')::uuid, coalesce((s ->> 'active')::boolean, true)
  from jsonb_array_elements(coalesce(p -> 'income_sources', '[]')) s;

  insert into public.financial_goals (id, workspace_id, name, target_amount, target_date, start_date, priority,
    account_id, planned_monthly_contribution, icon, lifecycle)
  select (g ->> 'id')::uuid, ws, g ->> 'name', (g ->> 'target_amount')::bigint, (g ->> 'target_date')::date,
    (g ->> 'start_date')::date, coalesce((g ->> 'priority')::int, 1), (g ->> 'account_id')::uuid,
    (g ->> 'planned_monthly_contribution')::bigint, coalesce(g ->> 'icon', 'flag'), coalesce(g ->> 'lifecycle', 'active')
  from jsonb_array_elements(coalesce(p -> 'goals', '[]')) g;

  if p -> 'budget' is not null and jsonb_typeof(p -> 'budget') = 'object' then
    perform public.save_budget_plan((p -> 'budget') || jsonb_build_object('workspace_id', ws));
  end if;
  return ws;
end;
$$;

-- Deletes the signed-in user's financial data (account deletion of the auth user
-- itself is done by an Edge Function with the service role).
create or replace function public.delete_my_data()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  delete from public.financial_workspaces where owner_id = auth.uid();
  delete from public.user_preferences where user_id = auth.uid();
  delete from public.profiles where id = auth.uid();
end;
$$;

-- Only the public entry points are callable by signed-in users.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.owns_workspace(uuid),
  public.create_transaction(jsonb),
  public.update_transaction(uuid, jsonb),
  public.delete_transaction(uuid),
  public.confirm_assessment_purchase(uuid, uuid, date, uuid),
  public.record_receipt(jsonb, jsonb),
  public.apply_receipt_to_estimate(uuid, jsonb, jsonb),
  public.pay_bill(uuid, uuid, date, bigint, uuid),
  public.add_goal_contribution(uuid, bigint, date, uuid),
  public.save_budget_plan(jsonb),
  public.bootstrap_workspace(jsonb),
  public.delete_my_data()
to authenticated;

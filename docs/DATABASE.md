# Database design (Phase 2)

Phase 1 stores `FinanceState` on-device. Phase 2 moves it to Supabase Postgres. This is the target design; migrations will live in `supabase/migrations`.

## Conventions

- UUID primary keys (`gen_random_uuid()`), `timestamptz` in UTC, `date` for local calendar dates.
- Money columns are `bigint` minor units with `CHECK (amount > 0)` where applicable. No `numeric`/`float` money.
- Every row has `workspace_id` (and `user_id` where useful); **RLS on every table**: `workspace_id IN (SELECT id FROM financial_workspaces WHERE owner_id = auth.uid())`.
- Financial writes go through `security definer` RPCs that run the same rules as `commands.ts` inside one transaction.
- Idempotency: `UNIQUE (workspace_id, idempotency_key)` on `transactions`; `UNIQUE (assessment_id)` on transactions with an assessment; `UNIQUE (bill_occurrence_id)`.
- AI output is stored as validated JSON (`ai_scan_results.result jsonb`) and never executed.

## Tables (consolidated from the proposed list)

| Table | Purpose / notes |
| --- | --- |
| `profiles` | 1:1 with `auth.users`; display name |
| `user_preferences` | auto-log flags, AI consent, image deletion, quiet hours (merged with notification preferences) |
| `financial_workspaces` | owner, base currency, time zone, country |
| `accounts` | type, opening balance, flags (net worth, spending funds), archived. **Covers assets and liabilities**: separate `assets`/`liabilities` tables are folded in; manually valued assets use `account_valuations` |
| `account_valuations` | dated manual values for property/vehicles/investments |
| `categories` | `parent_id` self-FK; defaults seeded per workspace |
| `income_sources` | schedule (frequency, anchor date, semi-monthly days), destination account |
| `budget_plans` | per workspace + month (`UNIQUE`), method, limits, allocation mode (replaces `budgets` + `budget_periods`) |
| `budget_category_limits` | plan × category → limit |
| `transactions` | one economic event: type, amount, currency, account, to_account, date, status, price_source, links (assessment, receipt, bill occurrence, goal, income source), idempotency key |
| `transaction_allocations` | category splits; `CHECK` via trigger that Σ = amount for expense/refund/interest |
| `transaction_postings` | **materialised postings** written by the RPC; balances = opening + Σ postings. A trigger rejects direct writes |
| `transaction_attachments` | storage paths for images/receipts (replaces `transaction_images`) |
| `recurring_rules` | bills, subscriptions, debt payments |
| `bill_occurrences` | generated per period (`UNIQUE (rule_id, due_date)` prevents duplicate generation); status; `transaction_id` |
| `financial_goals`, `goal_contributions` | contributions signed; reservations derived (account-level check in RPC) |
| `debt_accounts`, `debt_payment_schedules` | Phase 4 (interest rate, minimum payment, strategy) |
| `purchase_assessments` | includes saved-for-later outcome (replaces `saved_purchase_candidates`) |
| `receipts`, `receipt_items` | `UNIQUE (workspace_id, image_hash)`; reference + merchant index |
| `merchants`, `products`, `product_prices` | shared catalogue (no user data) |
| `user_price_history` | confirmed prices per user/product (pricing hierarchy level 2) |
| `ai_scan_results` | validated JSON, model, latency, status |
| `ai_usage_records` | per-request counts for server-side limits |
| `notification_events` | `UNIQUE (workspace_id, dedupe_key)` |
| `financial_snapshots` | monthly net worth / totals history |

## Source of truth for each figure

| Figure | Source |
| --- | --- |
| Account balance | `accounts.opening_balance` + Σ `transaction_postings.delta` |
| Liability owed | same, sign-flipped |
| Spending | Σ allocations of expense/interest − refunds |
| Income | Σ income transactions (never expected income) |
| Bills outstanding | `bill_occurrences` with status `upcoming` and no `transaction_id` |
| Goal saved | Σ `goal_contributions.amount` |
| Goal reservation | per account Σ saved of linked goals; RPC enforces ≤ balance |
| Net worth | balances of active accounts with `include_in_net_worth` |
| Snapshot values | historical copies only; never used for live totals |

## Phase 2 tests to add

RLS isolation (user A cannot select/insert into user B's workspace), idempotency under concurrent RPC calls, posting/balance consistency, duplicate receipt constraints.

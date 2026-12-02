# Database (Phase 2)

SpendLens stores each user's data in Supabase Postgres. The schema lives in `supabase/migrations` and is tested against real Postgres (PGlite) in `supabase/tests`.

| Migration | Contents |
| --- | --- |
| `20261203000100_core_schema.sql` | Tables, constraints, indexes |
| `20261203000200_security.sql` | `owns_workspace()`, RLS policies, grants, assessment-link trigger, `account_balances` view |
| `20261203000300_ledger_functions.sql` | Ledger RPCs (the only way to write transactions) |
| `20261203000400_storage.sql` | Private `scan-images` bucket and per-user folder policies |
| `20261203000500_api_grants.sql` | Explicit API grants (new Supabase projects grant none by default); revokes `TRUNCATE`, which bypasses RLS |

## Conventions

- UUID primary keys. The app generates ids on the device (`expo-crypto` `randomUUID`) and the RPCs accept them, so local and server ids are the same and retries are harmless.
- Money is `bigint` minor units with `CHECK` constraints. No `numeric` or `float` money.
- `date` for local calendar dates (workspace time zone), `timestamptz` (UTC) for instants.
- Every row carries `workspace_id`. One workspace per user (`financial_workspaces.owner_id`, unique).
- Category ids are workspace-scoped text slugs (`food`, `coffee`), keyed by `(workspace_id, id)`. Category foreign keys are `deferrable initially deferred` so a workspace delete cascades cleanly.

## Access model

| Table group | Client access (role `authenticated`) |
| --- | --- |
| `profiles`, `user_preferences` | Own row only |
| `financial_workspaces`, `accounts`, `categories`, `income_sources`, `budget_plans`, `budget_category_limits`, `bill_occurrences`, `financial_goals`, `purchase_assessments`, `notification_events` | Full CRUD inside own workspace (RLS via `owns_workspace(workspace_id)`) |
| `transactions`, `transaction_allocations`, `transaction_postings`, `receipts`, `goal_contributions`, `ai_scan_results`, `ai_usage_records` | **Read only.** Insert/update/delete revoked; writes go through the RPCs below |
| `account_balances` (view, `security_invoker`) | Read; RLS of the underlying tables applies |
| `anon` | Nothing in `public` |

A trigger on `purchase_assessments` stops clients from setting `outcome = 'purchased'` or `converted_transaction_id`; only `confirm_assessment_purchase` (and `delete_transaction`, which reverts it) can. Client edits to those fields are ignored, so a retried upsert of an assessment that was bought meanwhile is harmless.

Another trigger checks that an `account_id` on income sources, bills and goals belongs to the same workspace.

## Ledger RPCs

All are `security definer`, check `require_workspace()`, and mirror `src/domain/finance/commands.ts` (same validation as `validateTransaction`, same posting rules as `postingsFor`).

| Function | Mirrors | Idempotency |
| --- | --- | --- |
| `create_transaction(p jsonb)` | `addTransaction` | `UNIQUE (workspace_id, idempotency_key)`; a repeat returns the first row |
| `update_transaction(p_id, p jsonb)` | `updateTransaction` | Rebuilds allocations and postings; a single-category allocation follows an edited amount |
| `delete_transaction(p_id)` | `deleteTransaction` | Bill back to upcoming, assessment back to pending |
| `confirm_assessment_purchase(...)` | `confirmAssessmentPurchase` | Row lock + key `assessment:<id>` + unique index on `assessment_id` |
| `record_receipt(p_receipt, p_transaction)` | `recordReceipt` | Rejects same image hash, or same reference at the same merchant |
| `apply_receipt_to_estimate(...)` | `applyReceiptToEstimate` | Replaces the estimate on the same transaction |
| `pay_bill(...)` | `payBill` | Key `bill:<id>` + unique index on `bill_occurrence_id` |
| `add_goal_contribution(...)` | `addGoalContribution` | Client id; reservations on an account can't exceed its balance (row lock on the account) |
| `save_budget_plan(p jsonb)` | budget edit | Upsert per `(workspace_id, month)` |
| `bootstrap_workspace(p jsonb)` | onboarding | Returns the existing workspace if there is one |
| `delete_my_data()` | Settings → Delete | Deletes the caller's workspace, profile and preferences |

## Source of truth for each figure

| Figure | Source |
| --- | --- |
| Account balance | `accounts.opening_balance` + Σ `transaction_postings.delta` (the `account_balances` view); never stored |
| Liability owed | same, sign-flipped (`display_balance`) |
| Spending | Σ allocations of expense/interest − refunds (engine) |
| Income | Σ income transactions (never expected income) |
| Bills outstanding | `bill_occurrences` with status `upcoming` and no `transaction_id` |
| Goal saved | Σ `goal_contributions.amount` |

## App sync

The app keeps the full `FinanceState` on the device and the engine computes every figure from it. When signed in:

1. Sign-in loads the workspace (`supabaseTransport.loadSnapshot`, paged) and maps rows to domain objects (`src/services/sync/mappers.ts`).
2. Each store action runs its pure command, then `diffOps(before, after)` turns the change into outbox operations (`src/services/sync/ops.ts`).
3. The sync runner sends the outbox in order. A network failure leaves the rest queued and retries with backoff. A server rejection drops that operation, shows an error in Settings, and reloads the workspace from the server.
4. Demo data is never synced. Without `EXPO_PUBLIC_SUPABASE_URL` the app runs local-only.

## Tests

`npm run test:db` runs `supabase/tests` on PGlite with a small Supabase shim (`auth.uid()`, roles, `storage.objects`):

- Data isolation (criterion 24): a second user sees none of the first user's rows in any table, can't write into their workspace, can't change their accounts, can't use their ledger functions; anon reads nothing; scan images are private to the uploader's folder.
- Balance consistency: the full demo dataset replayed through `create_transaction` gives the same balances in `account_balances` as the TypeScript engine, and loads back identically.
- Ledger rules: direct inserts denied, idempotent creates, engine validation errors, one expense per assessment, receipt correction keeps one transaction, duplicate receipts, bill payment and reversal, goal reservation limit, idempotent bootstrap, `delete_my_data` scope.
- Sync end to end: a session of local commands, flushed through the outbox (twice, to simulate a retry), loads back with identical transactions and balances.

## Applying the migrations

With the Supabase CLI, linked to the project:

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

Or paste the files, in order, into the SQL editor.

The SpendLens project (`uoqbygskauhhsglxjnop`) has all five applied (2026-12-03). Its public URL and publishable key are committed in `.env.development` and `.env.production`; override them in `.env.local` to point at another project.

## Later phases

Planned tables not created yet: `account_valuations`, `recurring_rules`, `transaction_attachments`, `receipt_items`, `merchants`, `products`, `product_prices`, `user_price_history`, `debt_accounts`, `debt_payment_schedules`, `financial_snapshots`.

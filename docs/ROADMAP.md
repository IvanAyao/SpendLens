# Roadmap

## Phase 1: Financial foundation and UI ✅ (this release)

Project structure, navigation, design system, onboarding (3 paths + demo), home dashboard, manual income/expense/transfer/refund, monthly budget planner with category and nested limits, daily allowance modes, basic goals, deterministic engine with tests, simulated pre-purchase scan, simulated receipt and product logging, post-purchase feedback with undo, activity search/filter/CSV, basic insights, bills list, settings.

Everything is local with clearly labelled mock AI data.

## Phase 2: Backend and persistence (built)

Supabase Auth, migrations (see DATABASE.md), RLS, accounts and ledger RPCs with idempotency constraints, income/budget/goal persistence, secure image storage, local-to-cloud migration of Phase 1 data. Tests: data isolation (criterion 24), balance consistency, concurrent confirmations (criterion 23 at DB level).

Built: migrations, RLS, ledger RPCs, storage bucket, email/password sign-in, outbox sync, DB tests. Not done: migrating Phase 1 on-device data into a new cloud account (signing in loads the cloud workspace instead), realtime multi-device updates (changes from another device appear on next sign-in or reload).

## Phase 3: Core AI scanning

Expo Camera capture, image compression and hashing, Edge Function proxy to OpenAI multimodal, product recognition, price estimation, receipt OCR, category allocation, duplicate protection by hash/reference, historical price learning, usage limits. Both scan flows must work end to end before Phase 4.

## Phase 4: Complete financial management

Recurring rules and bill calendar with reminders, advanced goals, transfers UI, debt and credit card management (snowball/avalanche/custom, scenarios), full safe-to-spend with debt schedules, net worth with valuations and snapshots.

## Phase 5: Financial intelligence

Spending analytics, budget notifications (local + push, quiet hours), weekly/monthly reports, AI assistant with read-only scoped tools and grounded explanations, projections for spending, goals and debt.

## Phase 6: Production readiness

iOS/Android device testing, accessibility audit, offline handling, performance, security review, error monitoring, privacy controls, data export, account deletion, EAS build profiles, TestFlight and store preparation.

## Next steps after Phase 1

1. Create the Supabase project and write the first migrations + RLS tests.
2. Add EAS config (`eas.json`) and a development build to test camera and notifications on devices.
3. Port `commands.ts` rules into Postgres RPCs; reuse the engine tests as RPC tests.

# SpendLens product specification

**Tagline:** Know before you spend.

SpendLens is a premium consumer personal-finance app, not an accounting tool. It combines everyday budgeting with camera-first spending intelligence so every purchase decision is informed by the user's whole financial picture.

## Target user and market

Initial market: the Philippines (PHP, Asia/Manila, local accounts such as GCash, Maya, BPI, BDO, UnionBank). International users are supported through country, currency and time-zone settings. One base currency per workspace in the MVP.

## Pillars

1. **PLAN**: income sources (expected vs received), monthly budgets, category limits (nested), allowances, bills, accounts.
2. **DECIDE**: "Can I afford this?" projects a candidate purchase against daily, weekly, monthly, category, discretionary and account limits. It never deducts money.
3. **TRACK**: log purchases from a receipt, a purchased-product photo, a payment screenshot, or manual entry. Multi-category receipts are split so totals reconcile exactly.
4. **ACHIEVE**: savings goals with progress, required contributions, schedule status and reservations against account balances.

## Navigation

Five tabs: **Home**, **Budget**, **Scan** (prominent centre button), **Activity**, **Insights**. Accounts, goals, income, bills and settings are reached from Budget, Home and Insights.

## Onboarding

Progressive, skippable. Three paths:

| Path | Collects | Result |
| --- | --- | --- |
| Quick start | Name, country/currency/time zone, monthly spending allowance | Budget-based estimate; an "Everyday spending" account with no tracked balance so purchases can be logged |
| Monthly budgeting | + take-home pay, pay frequency, budgeting method | Income source, budget, savings allocation |
| Complete setup | + accounts with opening balances, a savings goal | Full balance-aware safe-to-spend |

Demo mode ("Explore with demo data") loads a realistic fictional user.

## Key rules (see FINANCIAL_ENGINE.md for detail)

- Expected income is never available cash.
- Assessments never create transactions; confirmation is explicit and idempotent.
- Transfers, card payments, savings moves and loan proceeds are never income or spending.
- Bills are commitments, not transactions, until paid.
- Goal reservations are excluded from discretionary funds; the same money cannot back two goals.
- AI explains; it never produces totals.
- Language is supportive and non-judgemental ("You have ₱305 left today").

## Affordability statuses

| Status | Meaning |
| --- | --- |
| Green "Fits your plan" | Within all applicable limits |
| Amber "Fits, but it's close" | Within limits but ≥ 80% of a limit would be used |
| Red "Over a limit" | Exceeds one or more limits |
| Gray "Not enough info" | No budget and no tracked balances |

The most restrictive status is shown, with the limits that triggered it. If the high end of an estimated price range would cross a limit, an uncertainty warning is shown. Budget fit and account liquidity are reported separately; without account data the app never claims sufficient cash exists.

## Phase 1 scope delivered

Premium home dashboard, monthly income and budget planning, manual expense/income/transfer/refund entry, category budgets with nesting, daily allowance (dynamic, reset, rollover), basic savings goals, functional navigation, simulated pre-purchase assessment, simulated receipt and purchased-product logging, post-purchase feedback with undo, activity search/filter/sort/CSV export, basic insights and net worth, bills list with pay action, settings with auto-log preferences.

## Monetisation (prepared, not implemented)

Free: manual tracking, basic budgets and goals, limited monthly AI scans. Pro: higher scan limits, advanced assessments and reports, AI assistant, advanced debt planning. Limits will be enforced server-side (Phase 3+); no payments until the core is stable.

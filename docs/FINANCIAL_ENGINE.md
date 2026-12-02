# Financial engine

Location: `src/domain/finance`. Pure TypeScript. Deterministic: the same state and date always produce the same output. No floats for money, no I/O, no AI.

## Money (`money.ts`)

- `Minor` = integer count of the currency's minor unit (PHP centavos). Every boundary calls `assertMinor`.
- `parseMoney("1,234.50")` parses strings digit-by-digit (no `parseFloat`).
- `formatMoney` formats with string maths; grouping by regex.
- `allocateProportionally(total, weights)` uses the largest-remainder method with BigInt intermediates; parts always sum exactly to `total`, ties go to the earliest index.

## Dates (`dates.ts`)

- Instants are UTC ISO strings. A transaction's `date` is the local calendar date in the **workspace** time zone (`toLocalDate`).
- Local-date arithmetic uses UTC `Date` objects, so the device's time zone never leaks in.
- Budget period = calendar month in the workspace time zone. Week = Monday to Sunday.

## Ledger and balances (`ledger.ts`): source of truth

Each transaction expands to **postings**: changes in an account's *net value* (assets +, liabilities −).

| Type | Postings | Spending? | Income? |
| --- | --- | --- | --- |
| income | account +amount | no | yes |
| expense | account −amount (on a card: owed goes up) | yes, by allocation | no |
| refund | account +amount | negative spending, by allocation | no |
| interest | account −amount | yes (Debt interest & fees) | no |
| transfer | from −amount, to +amount | no | no |
| debt_principal | from −amount, liability +amount (owed goes down) | no | no |
| savings_contribution | from −amount, to +amount | no | no |
| adjustment | account ±amount | no | no |

- **Balance** = opening net value + Σ postings. Display balance for liabilities = amount owed. Never stored.
- **Credit card purchase**: an `expense` on the card account. Spending is recognised at purchase; liability increases.
- **Card payment**: a `transfer` from cash to card. Reduces both cash and owed; not spending, so the purchase is never counted twice.
- **Loan proceeds**: a `transfer` *from* the loan account. Owed and cash both increase; never income.
- **Loan repayment**: `debt_principal` (principal) + `interest` (expense). Only interest and fees count as spending.
- **Net worth** = Σ asset balances − Σ liability balances over active accounts with `includeInNetWorth`, each account counted once. Illiquid assets (investments, other assets) count toward net worth but never toward spendable funds.
- **Untracked accounts** (`includeInNetWorth = includeInSpendingFunds = false`) record where a purchase was paid from without making any balance claim. Quick-start users get one.

Validation (`validateTransaction`): positive integer amount, workspace currency, known accounts, transfer destination present and different, debt principal goes to a liability, income goes to an asset, category allocations sum to the amount.

## Income (`income.ts`)

Expected occurrences are projected for weekly, biweekly, semi-monthly (default 15th and 30th, clamped), monthly (day clamped), one-time and irregular sources. An occurrence is *received* only when an income transaction from that source exists in the month. **Expected income is never added to balances or safe-to-spend.**

## Budget (`budget.ts`)

- Budgets recur: a month without its own plan uses the latest earlier plan. Editing a plan never touches transactions.
- `computeBudgetSummary(state, month)` returns planned income, received income, planned allocations (spending + savings + debt + emergency), unallocated income, actual spending, rollover in, remaining overall, and per-category lines.
- **Nested categories**: each allocation belongs to exactly one category. A parent line shows own + descendants (display only); overall spending sums allocations once.
- Warnings: allocations exceed planned income; top-level category limits exceed the overall limit; child limits exceed their parent.
- Rollover (optional) carries the previous month's remaining (positive or negative), bounded to 12 months back.

## Safe-to-spend (`safeToSpend.ts`)

Outputs the seven figures the spec requires:

1. **Total account funds**: balances of active, liquid asset accounts with `includeInSpendingFunds`.
2. **Remaining spending budget**: overall limit + rollover − spending this month.
3. **Reserved for bills**: unpaid (not linked to a transaction) bill occurrences due by period end, overdue included.
4. **Reserved for debt payments**: unpaid debt-payment occurrences due by period end.
5. **Reserved for goals**: goal reservations on eligible accounts + planned savings for the month not yet moved.
6. **Available discretionary funds**:
   - budget view = (2) − (3)
   - liquidity view = (1) − (3) − (4) − (5)
   - both available → the lower of the two (`balances_and_budget`); budget only → budget view labelled **estimate**; balances only → liquidity view; neither → `insufficient_data`.
7. **Daily allowance**, by mode:
   - *dynamic*: (discretionary + spent today) ÷ days left including today, floored; remaining today = allowance − spent today.
   - *reset*: (overall limit + rollover − this month's bills) ÷ days in month; remaining = base − spent today, capped at discretionary.
   - *rollover*: base × days elapsed − discretionary spending to date, capped at discretionary.

Payments linked to a bill are excluded from "spent today" so paying rent doesn't wipe out the daily allowance (it was already reserved).

**Double-count protection.** Paying a bill links its occurrence to the transaction: the amount leaves *reserved bills* exactly when it enters *spending* and the balance. A savings transfer lowers eligible funds and remaining planned savings by the same amount. Goal reservations only count on eligible accounts, so money already in a non-eligible savings account isn't excluded twice. Tests cover each case.

`explanation` lists every step, used by the "How is this calculated?" panel.

## Affordability (`affordability.ts`)

`assessAffordability(input, safeToSpend, state)` is read-only. Checks (only when applicable): today's allowance, weekly limit, monthly budget, category budget, discretionary funds, selected account balance minus goal reservations (skipped for credit cards and untracked accounts). Each check: before, after, capacity, status (red if after < 0; amber if ≥ 80% of capacity used; else green), and whether the top of the price range would cross. Overall status = most restrictive; gray when nothing applies.

## Receipts (`receipts.ts`)

- `validateReceipt`: line qty × price, lines vs subtotal, subtotal − discounts + taxes (unless VAT-inclusive) + service charges vs printed total (±1 minor unit), and a cash-tendered-as-total trap. The recorded amount is the final amount paid.
- `allocateReceipt`: groups lines by category and spreads the final total proportionally (so discounts, taxes and charges are shared consistently). Allocations always equal the total.

## Duplicates (`duplicates.ts`)

- Exact: same image hash, or same receipt reference at the same merchant → blocked.
- Probable: same merchant, same amount, within 2 days → warning only.
- Estimated match: an estimated expense (same merchant or within 30% of the amount, ±3 days) → the user may update it with the receipt (`applyReceiptToEstimate`) instead of adding a new expense.
- Nothing is merged or deleted automatically.

## Goals (`goals.ts`)

Progress, remaining, required monthly/weekly contribution, estimated completion (from planned monthly contribution), expected-by-now (linear) and status (on track, ahead, behind, completed, paused). `validateContribution` blocks withdrawals beyond the goal's balance and reservations that would exceed the linked account's balance.

## Commands (`commands.ts`)

`addTransaction`, `updateTransaction`, `deleteTransaction` (unlinks bills, assessments, receipts, goal contributions), `saveAssessment`, `setAssessmentOutcome`, `confirmAssessmentPurchase`, `recordReceipt`, `applyReceiptToEstimate`, `autoLogEligibility`, `linkBillPayment`, `payBill`, `addGoalContribution`. All transaction-creating commands are idempotent.

## Notifications, reports, explanations

- `evaluateBudgetAlerts`: thresholds 50/80/90/100/over-100 per scope and month; each key fires once. Hypothetical (pre-purchase) warnings are never logged.
- `buildReport`: income, spending, cash flow, savings, by category/merchant/day, estimated vs confirmed. Category, merchant and daily totals all reconcile with total spending.
- `monthlyInsights`: only compares months when the previous month has ≥ 3 transactions; projections are flagged.
- `explainSafeToSpend` builds text from engine numbers; `findUngroundedAmounts` rejects any text containing a money figure the engine did not produce (the guard for future AI explanations).

## Acceptance criteria → tests

| # | Criterion | Test |
| --- | --- | --- |
| 1 | Income updates the correct account | `ledger.test.ts` "1." |
| 2 | Expected income doesn't increase cash | `budget.test.ts` "2." |
| 3 | Budgets compute remaining allocations | `budget.test.ts` "3." |
| 4 | Assessments never create expenses | `assessments.test.ts` "4." |
| 5 | Edits recalculate affordability | `assessments.test.ts` "5." |
| 6 | Confirmed purchase → exactly one transaction | `assessments.test.ts` "6 & 23." |
| 7 | Receipt allocations reconcile | `receipts.test.ts` "7." |
| 8 | Duplicate receipt scans blocked | `receipts.test.ts` "8." |
| 9 | Correcting an estimate doesn't double deduct | `receipts.test.ts` "9." |
| 10 | Transfers aren't income/expense | `ledger.test.ts` "10." |
| 11 | Card purchases increase liabilities | `ledger.test.ts` "11." |
| 12 | Card payments don't double count | `ledger.test.ts` "12." |
| 13 | Loan principal and interest | `ledger.test.ts` "13." |
| 14 | Unpaid bills vs paid transactions | `safeToSpend.test.ts` "14 & 29." |
| 15 | Savings transfers aren't spending | `ledger.test.ts` "15." |
| 16 | Reserved goal funds aren't discretionary | `safeToSpend.test.ts` "16." |
| 17 | Same funds can't back two goals | `goals.test.ts` "17." |
| 18 | Edit/delete recalculates balances | `ledger.test.ts` "18." |
| 19 | Refunds update accounts and budgets | `ledger.test.ts` "19." |
| 20 | Periods respect time zone | `dates.test.ts` |
| 21 | Threshold notifications not duplicated | `reports.test.ts` "notifications" |
| 22 | Failed scans don't change balances | `receipts.test.ts` "22."; mock provider failure in `schemas.test.ts` |
| 23 | Concurrent confirmations → one transaction | `assessments.test.ts` "6 & 23." (local; DB unique constraint in Phase 2) |
| 24 | Users can't access others' data | `supabase/tests/database.test.ts` → data isolation (`npm run test:db`) |
| 25 | Net worth has no duplicates | `ledger.test.ts` "25." |
| 26 | Reports reconcile | `reports.test.ts` "reports" |
| 27 | No floating-point errors | `money.test.ts` |
| 28 | Auto-logged receipts can be undone | `receipts.test.ts` "28." |
| 29 | Commitments not deducted twice | `safeToSpend.test.ts` "14 & 29.", savings transfer test |
| 30 | AI explanations don't invent totals | `reports.test.ts` "AI explanations" |

## Known limitations

- Multi-currency workspaces are rejected, not converted.
- Debt accounts, recurring bill generation, transfers UI and asset valuations are Phase 4; the engine already handles the ledger rules.
- Concurrency in Phase 1 is single-threaded JS; true concurrent safety needs the Phase 2 unique constraint on `(user_id, idempotency_key)`.

# CLAUDE.md

Guidance for AI coding agents working on SpendLens. Read `AGENTS.md` too (Expo-specific rules: routes live in `src/app/`, use `npx expo install` for packages, never hand-edit `ios/` or `android/`).

## Non-negotiable rules

1. **Money is integer minor units** (`Minor = number`, e.g. centavos). Never use floats for money. Parse with `parseMoney`, display with `formatMoney`, split with `allocateProportionally`.
2. **All financial numbers come from `src/domain/finance`.** UI and AI never compute totals. AI may only *explain* engine output, and any AI text must pass `findUngroundedAmounts`.
3. **Balances are derived, never stored.** A balance is opening balance + ledger postings (`ledger.ts`). Do not add editable balance fields.
4. **Pre-purchase assessments never create transactions.** Only `confirmAssessmentPurchase` does, exactly once (idempotency key derived from the assessment id).
5. **Every transaction-creating command is idempotent** via `idempotencyKey`. UI forms create one key per form instance (`useRef(newId())`).
6. **Transfers, card payments, savings contributions, loan proceeds and principal repayments are not spending or income.** Classification lives in `spendingAllocations` / `incomeAmount`.
7. **Budget periods use the workspace time zone** (`toLocalDate`). Never use the device time zone implicitly.
8. **Mock data must be labelled.** Anything from `MockRecognitionProvider` or `buildDemoState` shows a `MockBadge` or "demo" tag.
9. **No secrets in the app.** Only `EXPO_PUBLIC_*` variables reach the bundle and they must be public values.
10. **Expected income is a plan, not cash.**

## Where things live

- Engine: `src/domain/finance/*` (pure, no React). Tests in `src/domain/finance/__tests__`.
- Commands (state transitions): `src/domain/finance/commands.ts`. The Zustand store (`src/store/useAppStore.ts`) only wraps these.
- AI: `src/services/ai` (interface, Zod schemas, mock provider, remote stub).
- Design tokens: `src/theme/tokens.ts` and `tailwind.config.js` (kept in sync by a test).

## Workflow

- `npm run check` (lint + typecheck + tests) must pass before you finish.
- Add or update a test in `src/domain/finance/__tests__` for any change to financial rules. The acceptance-criteria map is in `docs/FINANCIAL_ENGINE.md`.
- Keep screens thin: derive data with hooks from `src/store/useFinance.ts` and engine functions.
- Use the UI primitives in `src/components/ui`. Status must never rely on colour alone (icon + words).

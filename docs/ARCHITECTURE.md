# Architecture

## Layers

```
┌──────────────────────────────────────────────────────────────┐
│ UI: Expo Router screens (src/app) + components (src/components)│
│     reads derived data through hooks, never computes money    │
├──────────────────────────────────────────────────────────────┤
│ State: Zustand store (src/store/useAppStore.ts)               │
│     persists FinanceState; every change calls a domain command │
├──────────────────────────────────────────────────────────────┤
│ Domain: src/domain/finance  (pure TypeScript, no React/IO)    │
│     money · dates · ledger · budget · income · safe-to-spend   │
│     affordability · receipts · duplicates · goals · reports   │
│     notifications · explain · commands                         │
├──────────────────────────────────────────────────────────────┤
│ Services: src/services/ai  RecognitionProvider interface       │
│     MockRecognitionProvider (Phase 1) · Edge Function client (P3)│
├──────────────────────────────────────────────────────────────┤
│ Backend (Phase 2+): Supabase Postgres + RLS, Auth, Storage,    │
│     Edge Functions (AI proxy, ledger RPCs, usage limits)       │
└──────────────────────────────────────────────────────────────┘
```

### Why this shape

- **The finance engine is the product's core and its riskiest part**, so it is pure, deterministic and tested without any UI. The same functions will run in Edge Functions (Deno can import the TypeScript) so server and client agree.
- **Commands are pure state transitions** (`state → state`). The local store uses them directly in Phase 1; in Phase 2 they become the specification for Postgres RPCs with the same idempotency rules and DB constraints as a second line of defence.
- **AI is behind one interface** shared by both scan flows. Recognition output is validated by Zod and only ever fills typed fields.

## Key decisions

| Decision | Choice | Reason |
| --- | --- | --- |
| Money type | Integer minor units (`number`, safe-integer checked); BigInt only inside proportional allocation | No float errors; JSON-friendly |
| Balances | Derived from opening balance + postings | No independently editable totals that can drift |
| Period boundaries | Workspace IANA time zone via `Intl.DateTimeFormat` | Budgets reset at the user's midnight, not UTC |
| Transactions | One row per economic event with category `allocations`; postings derived | Splits reconcile; transfers never double count |
| Persistence (Phase 1) | Zustand `persist` + AsyncStorage | Runnable without credentials |
| Server state (Phase 2+) | TanStack Query (already provided at the root; used for scan mutations now) | Caching, retries, offline |
| Routing | Expo Router, routes in `src/app` | File-based, typed params |
| Styling | NativeWind 4 + central tokens | One token source for light/dark |
| Validation | Zod for all AI responses (and later API payloads) | Untrusted input boundary |

## Data flow examples

**Can I afford this?** capture → `RecognitionProvider.recognizeProduct` (mock) → Zod parse → `resolvePrice` (hierarchy) → user edits → `assessAffordability(input, computeSafeToSpend(state, today), state)` recomputed on every edit → buttons: *I bought this* (`confirmAssessmentPurchase`, idempotent) / *Skip* / *Save for later* (`setAssessmentOutcome`).

**Log a receipt** capture → `extractReceipt` → Zod → `validateReceipt` + duplicate checks (`findExactDuplicateReceipt`, `findProbableDuplicates`, `findEstimatedMatches`) → optional auto-log if `autoLogEligibility` passes → `recordReceipt` (allocations via `allocateReceipt`) or `applyReceiptToEstimate` → feedback screen compares engine output before/after, with Undo.

## Folder structure

See README. Rule of thumb: nothing in `src/domain` imports React, Expo or the store.

## Compatibility notes (Expo SDK 58)

- Expo Router 58 bundles React Navigation internally; import `Tabs` from `expo-router/tabs` and `Stack` from `expo-router`.
- NativeWind 4.2 requires Tailwind 3.x and Reanimated (4.x forwards to `react-native-worklets`), configured in `babel.config.js` and `metro.config.js`.
- TypeScript 6 deprecates `baseUrl`; path aliases use `paths` only (`@/*` → `src/*`). Jest mirrors the alias with `moduleNameMapper`.
- `npx expo install` needs network access to Expo's API for version checks; in restricted environments use `EXPO_OFFLINE=1 npx expo install …`, which resolves versions from the bundled SDK manifest.

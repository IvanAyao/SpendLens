# SpendLens

**Know before you spend.** SpendLens is a camera-first personal finance app: check whether a purchase fits your plan before you buy, log it after with a receipt photo, and keep budgets, bills and savings goals on track.

> **Status: Phase 2 (Supabase backend).** Sign-in, a Postgres ledger with Row Level Security, and sync are in place. AI scanning still uses a **mock provider**. See [docs/ROADMAP.md](docs/ROADMAP.md).

## Product pillars

| Pillar | What it does |
| --- | --- |
| **Plan** | Income, monthly budgets, category limits, bills, accounts |
| **Decide** | "Can I afford this?" checks a purchase against every limit before you buy |
| **Track** | Log purchases from a receipt, a product photo or manual entry |
| **Achieve** | Savings goals with progress, required contributions and reservations |

## Quick start

Requirements: Node 20+ (tested on Node 22), npm, and either Expo Go, an iOS simulator, an Android emulator, or a browser.

```bash
npm install
npm start          # then press i (iOS), a (Android) or w (web)
```

The app is configured for the SpendLens Supabase project (`.env.development` / `.env.production`, public values only). To use another project, apply `supabase/migrations` to it (see [docs/DATABASE.md](docs/DATABASE.md#applying-the-migrations)) and set its URL and anon key in `.env.local`.

On first launch choose **Explore with demo data** to see a fully populated account, or **Get started** to go through onboarding (Quick start, Monthly budgeting or Complete setup).

Some native modules (camera, notifications, secure store) need a development build rather than Expo Go once they are used for real in later phases: `npx expo run:ios` / `npx expo run:android`, or `eas build --profile development`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm start` | Expo dev server |
| `npm test` | Jest test suite (finance engine, AI schemas, onboarding, demo data) |
| `npm run typecheck` | TypeScript strict type check |
| `npm run lint` | ESLint (eslint-config-expo) |
| `npm run test:db` | Database tests: migrations, RLS isolation, ledger RPCs and sync on real Postgres (PGlite) |
| `npm run check` | Lint, typecheck, `npm test` and `npm run test:db` |

## Tech stack

Expo SDK 58 (React Native 0.88, React 19.3), TypeScript strict, Expo Router, NativeWind 4 (Tailwind 3), Zustand, TanStack Query, Zod, AsyncStorage (Phase 1 persistence). Supabase (Postgres, Auth, Storage, Edge Functions) and OpenAI multimodal arrive in Phases 2 and 3.

## Project layout

```
src/
  app/                 Expo Router screens (tabs, scan flows, goals, settings…)
  components/ui/       Design-system primitives (Text, Card, Button, Field…)
  components/finance/  Finance-specific components (pickers, budget lines, rows)
  components/scan/     Shared capture step for both scan flows
  domain/finance/      Deterministic finance engine (pure TypeScript, fully tested)
  services/ai/         Recognition provider interface, Zod schemas, mock provider
  store/               Zustand store, onboarding builder, React hooks
  mocks/               Demo data and mock scan samples (clearly labelled)
  theme/               Design tokens and Tailwind CSS entry
docs/                  Product, architecture, database, engine, AI, design, security, roadmap
```

## Documentation

- [Product spec](docs/PRODUCT_SPEC.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Financial engine](docs/FINANCIAL_ENGINE.md), including the acceptance-criteria test map
- [Database design](docs/DATABASE.md) (Phase 2)
- [AI scanning](docs/AI_SCANNING.md)
- [Design system](docs/DESIGN_SYSTEM.md)
- [Security and privacy](docs/SECURITY.md)
- [Roadmap](docs/ROADMAP.md)

## Important limitations

- Mock AI only. Scan results are canned samples and are labelled "Demo AI data" everywhere they appear.
- Without a Supabase project configured, data lives only on the device. Demo data is never uploaded.
- Single currency per workspace. No exchange rates.
- Not financial advice. SpendLens shows arithmetic on the numbers you enter; it does not know your real bank balances.

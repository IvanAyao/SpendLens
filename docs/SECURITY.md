# Security and privacy

Financial data and purchase photos are sensitive personal data.

## Phase 1 (current)

- All data stays on the device in AsyncStorage. Nothing is sent to any server. Mock AI makes no network calls.
- No secrets in the codebase. Only `EXPO_PUBLIC_*` variables are bundled, and they hold public values only (see `.env.example`).
- No card numbers, bank passwords or payment credentials are collected anywhere. Accounts are names and balances the user types.
- "Delete all data" in Settings wipes local state. CSV export via the system share sheet.
- Known limitation: AsyncStorage is not encrypted. Acceptable for local demo data; Phase 2 moves financial data to Supabase and keeps only the auth session on-device in SecureStore.

## Phase 2+ controls

| Area | Control |
| --- | --- |
| Auth | Supabase Auth; session tokens in `expo-secure-store` |
| Data isolation | RLS on every table, keyed to the workspace owner; RLS tests in CI |
| Writes | `security definer` RPCs with input validation and idempotency keys; direct writes to postings blocked |
| Storage | Private buckets; short-lived signed URLs; optional deletion after analysis |
| AI | Key only in Edge Function secrets; per-user rate limits and quotas; Zod validation; image text treated as untrusted |
| Data minimisation | Send only the image (and category list) to AI; assistant tools return narrowly scoped aggregates, never raw tables |
| Assistant | Read-only functions; any change (budget edit, transaction) requires explicit user confirmation in the UI; no payments or transfers ever executed |
| Consent | AI processing consent toggle; privacy policy before first real scan |
| Account deletion / export | Server-side cascade delete and full export (Phase 6) |
| Logging | No financial values or images in logs; error monitoring with PII scrubbing (Phase 6) |

## Out of scope for the MVP

Live bank integrations, payment execution, storing full card numbers.

## Compliance

Designed toward the Philippine Data Privacy Act (RA 10173) and GDPR-style principles: purpose limitation, minimisation, user access/export/deletion, consent for AI processing.

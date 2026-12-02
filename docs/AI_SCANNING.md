# AI scanning

## Principle

AI recognises and extracts. The deterministic engine calculates. AI never produces totals, balances or affordability verdicts.

## One service, two workflows

`RecognitionProvider` (`src/services/ai/types.ts`) is shared by:

- **Can I afford this?** `recognizeProduct` → price hierarchy → `assessAffordability` (no transaction).
- **Log a purchase** `extractReceipt` or `recognizeProduct` → validation → `recordReceipt` / expense (transaction).

| Implementation | Status |
| --- | --- |
| `MockRecognitionProvider` | **Phase 1, active.** Returns canned samples from `src/mocks/scanSamples.ts`. No network. Results are flagged `isMock` and shown with a "Demo AI data" badge. |
| `RemoteRecognitionProvider` | Stub that returns `not_configured`. Phase 3 replaces it with a Supabase Edge Function client. |

Selected by `EXPO_PUBLIC_AI_PROVIDER` (`mock` default).

## Pipeline separation (Phase 3 target)

| Stage | Where | Output |
| --- | --- | --- |
| Image compression / hashing | App | JPEG ≤ ~1600px, SHA-256 hash for duplicates |
| Upload | App → private Storage bucket | short-lived signed URL |
| Image recognition + OCR | Edge Function → OpenAI multimodal | JSON validated by `ProductRecognitionSchema` / `ReceiptExtractionSchema` |
| Price lookup | Edge Function | user history → merchant data → AI estimate |
| Category classification | Edge Function (model suggestion) | category id from the workspace's list only |
| Financial calculations | App/Edge (engine) | deterministic |
| Explanations | Edge Function | text checked by `findUngroundedAmounts` |

## Schemas

`src/services/ai/schemas.ts`. Money fields are non-negative integers (minor units); floats are rejected. Confidence is 0..1 and is described to users as the model's own rating, never a calibrated probability.

## Pricing hierarchy (`resolvePrice`)

1. Visible price tag / menu price
2. User's previously confirmed price for the product
3. Verified merchant price
4. AI local-market estimate (always labelled "Estimated price", with a range when available)
5. Manual entry

Editing the price switches the source to "Entered by you".

## Safety

- Text inside images is untrusted input. It only fills typed schema fields; it is never used as instructions or executed (prompt-injection lines in receipts fail schema validation or remain inert text).
- The OpenAI key exists only as an Edge Function secret.
- Server-side: per-user rate limits and monthly scan quotas (`ai_usage_records`), request timeouts, max one retry, duplicate request protection by image hash, configurable model names.
- Failed or invalid scans return an error; the app offers manual entry and no balances change.
- Consent toggle in Settings gates real AI processing; optional image deletion after analysis.

## Phase 1 sample scenarios

Products: menu-board latte (visible price), running shoes (AI estimate with range), headphones (price tag), noodles ×2 (estimate), blurry photo (recognition fails). Receipts: supermarket (3 categories, VAT-inclusive), restaurant (service charge, change given), crumpled receipt (totals don't reconcile → review required).

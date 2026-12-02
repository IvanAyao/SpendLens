/**
 * Price resolution hierarchy for scanned products:
 *   1. visible price tag / menu   2. user's own confirmed price
 *   3. verified merchant data     4. AI local-market estimate   5. manual entry
 * An AI estimate is never presented as exact.
 */
import type { Minor } from './money';
import type { PriceSource } from './types';

export interface PriceCandidate {
  source: PriceSource;
  amount: Minor;
  range?: { low: Minor; high: Minor };
}

const ORDER: PriceSource[] = ['visible_price', 'user_history', 'merchant_verified', 'ai_estimate', 'manual'];

export function resolvePrice(candidates: readonly PriceCandidate[]): PriceCandidate | null {
  const valid = candidates.filter((c) => Number.isSafeInteger(c.amount) && c.amount > 0);
  for (const source of ORDER) {
    const hit = valid.find((c) => c.source === source);
    if (hit) return hit;
  }
  return null;
}

export function isEstimatedSource(source: PriceSource): boolean {
  return source === 'ai_estimate';
}

export const PRICE_SOURCE_LABEL: Record<PriceSource, string> = {
  visible_price: 'Price on tag',
  user_history: 'Your last price',
  merchant_verified: 'Store price',
  ai_estimate: 'Estimated price',
  manual: 'Entered by you',
  receipt: 'From receipt',
};

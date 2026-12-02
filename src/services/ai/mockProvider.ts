/**
 * MOCK recognition provider. Returns canned, clearly labelled sample data so
 * the full scan journey can be tried without an AI backend. It is NOT a real
 * integration and makes no network calls.
 */
import { MOCK_PRODUCTS, MOCK_RECEIPTS } from '@/mocks/scanSamples';

import { ProductRecognitionSchema, ReceiptExtractionSchema } from './schemas';
import type { RecognitionProvider, ScanResult } from './types';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function validate<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false } }, raw: unknown): ScanResult<T> {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: 'invalid_response', message: 'The scan result could not be read.' };
  return { ok: true, data: parsed.data, isMock: true, provider: 'mock' };
}

export class MockRecognitionProvider implements RecognitionProvider {
  readonly name = 'mock';
  readonly isMock = true;
  constructor(private readonly latencyMs = 900) {}

  async recognizeProduct(_image: { uri: string; hash: string }, hint?: { sampleId?: string }) {
    await wait(this.latencyMs);
    const sample = MOCK_PRODUCTS.find((p) => p.id === hint?.sampleId) ?? MOCK_PRODUCTS[0];
    if (!sample || sample.id === 'unrecognisable') {
      return { ok: false as const, error: 'unrecognised' as const, message: "We couldn't recognise this item." };
    }
    return validate(ProductRecognitionSchema, sample.result);
  }

  async extractReceipt(_image: { uri: string; hash: string }, hint?: { sampleId?: string }) {
    await wait(this.latencyMs);
    const sample = MOCK_RECEIPTS.find((r) => r.id === hint?.sampleId) ?? MOCK_RECEIPTS[0];
    if (!sample) return { ok: false as const, error: 'unrecognised' as const, message: 'No receipt found.' };
    return validate(ReceiptExtractionSchema, sample.result);
  }
}

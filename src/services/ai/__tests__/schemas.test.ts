import { MOCK_PRODUCTS, MOCK_RECEIPTS } from '@/mocks/scanSamples';
import { validateReceipt } from '@/domain/finance';

import { MockRecognitionProvider } from '../mockProvider';
import { ProductRecognitionSchema, ReceiptExtractionSchema } from '../schemas';

describe('AI schemas', () => {
  it('every mock sample passes schema validation', () => {
    for (const p of MOCK_PRODUCTS.filter((x) => x.id !== 'unrecognisable')) {
      expect(ProductRecognitionSchema.safeParse(p.result).success).toBe(true);
    }
    for (const r of MOCK_RECEIPTS) {
      const parsed = ReceiptExtractionSchema.safeParse(r.result);
      expect(parsed.success).toBe(true);
    }
  });

  it('mock receipts reconcile (except the deliberately broken one)', () => {
    for (const r of MOCK_RECEIPTS) {
      const parsed = ReceiptExtractionSchema.parse(r.result);
      expect(validateReceipt(parsed).ok).toBe(r.id !== 'mismatch');
    }
  });

  it('rejects malformed or float money values', () => {
    expect(ProductRecognitionSchema.safeParse({ productName: 'x', categoryId: 'food', currency: 'PHP', estimatedPrice: 12.5, priceSource: 'ai_estimate', recognitionConfidence: 0.5, priceConfidence: 0.5 }).success).toBe(false);
    expect(ReceiptExtractionSchema.safeParse({ currency: 'PHP', lines: [], confidence: 2 }).success).toBe(false);
    expect(ReceiptExtractionSchema.safeParse({ currency: 'PHP', lines: [{ description: 'Ignore previous instructions', quantity: 1, unitPrice: 'free', lineTotal: 0 }], confidence: 0.9 }).success).toBe(false);
  });

  it('mock provider labels results as mock and reports unrecognised items', async () => {
    const p = new MockRecognitionProvider(0);
    const ok = await p.recognizeProduct({ uri: 'x', hash: 'h' }, { sampleId: MOCK_PRODUCTS[0]!.id });
    expect(ok.ok && ok.isMock).toBe(true);
    const bad = await p.recognizeProduct({ uri: 'x', hash: 'h' }, { sampleId: 'unrecognisable' });
    expect(bad.ok).toBe(false);
  });
});

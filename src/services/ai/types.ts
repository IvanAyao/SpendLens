import type { ProductRecognition, ReceiptExtractionParsed } from './schemas';

export interface ScanImage {
  uri: string;
  /** Content hash used for duplicate detection. */
  hash: string;
}

export type ScanResult<T> =
  | { ok: true; data: T; isMock: boolean; provider: string }
  | { ok: false; error: 'timeout' | 'invalid_response' | 'rate_limited' | 'not_configured' | 'unrecognised'; message: string };

/**
 * The shared recognition service used by both "Can I afford this?" and
 * "Log a purchase". Implementations: MockRecognitionProvider (Phase 1) and an
 * Edge Function client (Phase 3). Financial maths never happens here.
 */
export interface RecognitionProvider {
  readonly name: string;
  readonly isMock: boolean;
  recognizeProduct(image: ScanImage, hint?: { sampleId?: string }): Promise<ScanResult<ProductRecognition>>;
  extractReceipt(image: ScanImage, hint?: { sampleId?: string }): Promise<ScanResult<ReceiptExtractionParsed>>;
}

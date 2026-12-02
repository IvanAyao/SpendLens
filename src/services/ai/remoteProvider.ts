/**
 * Placeholder for the Phase 3 Supabase Edge Function client. The OpenAI key
 * lives only on the server; the app sends the image to `scan-product` /
 * `scan-receipt` and receives Zod-validated JSON. Not implemented in Phase 1.
 */
import type { RecognitionProvider, ScanResult } from './types';

const notConfigured = async (): Promise<ScanResult<never>> => ({
  ok: false,
  error: 'not_configured',
  message: 'AI scanning is not available yet. Enter the details manually.',
});

export class RemoteRecognitionProvider implements RecognitionProvider {
  readonly name = 'supabase-edge';
  readonly isMock = false;
  recognizeProduct = notConfigured;
  extractReceipt = notConfigured;
}

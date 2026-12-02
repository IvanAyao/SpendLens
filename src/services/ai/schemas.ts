/**
 * Zod schemas for every structured AI response. Any model output that fails
 * validation is discarded and the user is offered manual entry. Text found in
 * images is untrusted data: it is only ever placed into these typed fields,
 * never executed or used as instructions.
 */
import { z } from 'zod';

const minor = z.number().int().nonnegative();
const confidence = z.number().min(0).max(1);

export const PriceSourceSchema = z.enum(['visible_price', 'user_history', 'merchant_verified', 'ai_estimate', 'manual']);

export const ProductRecognitionSchema = z.object({
  productName: z.string().min(1).max(120),
  brand: z.string().max(80).optional(),
  merchant: z.string().max(80).optional(),
  quantity: z.number().int().positive().default(1),
  size: z.string().max(40).optional(),
  categoryId: z.string().min(1),
  currency: z.string().length(3),
  visiblePrice: minor.optional(),
  estimatedPrice: minor.optional(),
  priceRange: z.object({ low: minor, high: minor }).refine((r) => r.low <= r.high, 'low must be <= high').optional(),
  priceSource: PriceSourceSchema,
  recognitionConfidence: confidence,
  priceConfidence: confidence,
});
export type ProductRecognition = z.infer<typeof ProductRecognitionSchema>;

export const ReceiptLineSchema = z.object({
  description: z.string().min(1).max(120),
  quantity: z.number().int().nonnegative(),
  unitPrice: minor,
  lineTotal: minor,
  categoryId: z.string().optional(),
});

export const ReceiptExtractionSchema = z.object({
  merchant: z.string().max(120).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  time: z.string().max(10).optional(),
  reference: z.string().max(60).optional(),
  currency: z.string().length(3),
  lines: z.array(ReceiptLineSchema).max(200),
  subtotal: minor.optional(),
  discounts: minor.default(0),
  taxes: minor.default(0),
  taxIncluded: z.boolean().optional(),
  serviceCharges: minor.default(0),
  total: minor.optional(),
  cashTendered: minor.optional(),
  change: minor.optional(),
  paymentMethod: z.string().max(40).optional(),
  confidence,
});
export type ReceiptExtractionParsed = z.infer<typeof ReceiptExtractionSchema>;

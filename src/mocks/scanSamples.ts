/**
 * MOCK AI DATA. Sample scan results for the Phase 1 simulated camera.
 * Prices are illustrative, not real market data. All amounts in centavos.
 */
export interface ProductSample {
  id: string;
  label: string;
  emoji: string;
  result: unknown;
}

export const MOCK_PRODUCTS: ProductSample[] = [
  {
    id: 'latte',
    label: 'Iced latte (menu board)',
    emoji: '☕',
    result: {
      productName: 'Iced Spanish Latte, Grande',
      merchant: 'Demo Café',
      quantity: 1,
      size: '16 oz',
      categoryId: 'coffee',
      currency: 'PHP',
      visiblePrice: 18500,
      priceSource: 'visible_price',
      recognitionConfidence: 0.92,
      priceConfidence: 0.95,
    },
  },
  {
    id: 'sneakers',
    label: 'Running shoes (no price tag)',
    emoji: '👟',
    result: {
      productName: 'Road running shoes',
      brand: 'Generic Sport',
      quantity: 1,
      categoryId: 'shopping',
      currency: 'PHP',
      estimatedPrice: 420000,
      priceRange: { low: 350000, high: 560000 },
      priceSource: 'ai_estimate',
      recognitionConfidence: 0.81,
      priceConfidence: 0.45,
    },
  },
  {
    id: 'headphones',
    label: 'Wireless headphones (price tag)',
    emoji: '🎧',
    result: {
      productName: 'Wireless noise-cancelling headphones',
      brand: 'Generic Audio',
      merchant: 'Demo Electronics',
      quantity: 1,
      categoryId: 'shopping',
      currency: 'PHP',
      visiblePrice: 899900,
      priceSource: 'visible_price',
      recognitionConfidence: 0.88,
      priceConfidence: 0.9,
    },
  },
  {
    id: 'groceries',
    label: 'Instant noodles pack',
    emoji: '🍜',
    result: {
      productName: 'Instant noodles, 6-pack',
      quantity: 2,
      categoryId: 'groceries',
      currency: 'PHP',
      estimatedPrice: 9500,
      priceRange: { low: 8000, high: 11500 },
      priceSource: 'ai_estimate',
      recognitionConfidence: 0.9,
      priceConfidence: 0.6,
    },
  },
  { id: 'unrecognisable', label: 'Blurry photo (scan fails)', emoji: '🌫️', result: null },
];

export interface ReceiptSample {
  id: string;
  label: string;
  emoji: string;
  result: unknown;
}

export const MOCK_RECEIPTS: ReceiptSample[] = [
  {
    id: 'supermarket',
    label: 'Supermarket receipt (3 categories)',
    emoji: '🧾',
    result: {
      merchant: 'Demo Supermart',
      reference: 'SI-000482',
      currency: 'PHP',
      lines: [
        { description: 'Jasmine rice 5kg', quantity: 1, unitPrice: 32000, lineTotal: 32000, categoryId: 'groceries' },
        { description: 'Eggs, tray of 12', quantity: 1, unitPrice: 15000, lineTotal: 15000, categoryId: 'groceries' },
        { description: 'Chicken breast 1kg', quantity: 1, unitPrice: 23000, lineTotal: 23000, categoryId: 'groceries' },
        { description: 'Laundry detergent', quantity: 2, unitPrice: 10000, lineTotal: 20000, categoryId: 'household' },
        { description: 'Cold brew bottle', quantity: 1, unitPrice: 10000, lineTotal: 10000, categoryId: 'coffee' },
      ],
      subtotal: 100000,
      discounts: 0,
      taxes: 10714,
      taxIncluded: true,
      serviceCharges: 0,
      total: 100000,
      cashTendered: 100000,
      change: 0,
      paymentMethod: 'GCash',
      confidence: 0.94,
    },
  },
  {
    id: 'restaurant',
    label: 'Restaurant bill (service charge)',
    emoji: '🍽️',
    result: {
      merchant: 'Demo Kitchen',
      reference: 'OR-11873',
      currency: 'PHP',
      lines: [
        { description: 'Chicken adobo', quantity: 2, unitPrice: 28500, lineTotal: 57000, categoryId: 'food' },
        { description: 'Calamansi juice', quantity: 2, unitPrice: 9500, lineTotal: 19000, categoryId: 'food' },
      ],
      subtotal: 76000,
      discounts: 0,
      taxes: 0,
      serviceCharges: 7600,
      total: 83600,
      cashTendered: 100000,
      change: 16400,
      confidence: 0.9,
    },
  },
  {
    id: 'mismatch',
    label: 'Crumpled receipt (totals don’t match)',
    emoji: '📃',
    result: {
      merchant: 'Demo Hardware',
      currency: 'PHP',
      lines: [{ description: 'Extension cord', quantity: 1, unitPrice: 45000, lineTotal: 45000, categoryId: 'other' }],
      subtotal: 45000,
      discounts: 0,
      taxes: 0,
      serviceCharges: 0,
      total: 54000,
      confidence: 0.55,
    },
  },
];

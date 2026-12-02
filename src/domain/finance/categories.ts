import type { Category } from './types';

/** Default categories. IDs are stable slugs so budgets and tests can reference them. */
export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'housing', name: 'Housing', icon: 'home', kind: 'essential' },
  { id: 'utilities', name: 'Utilities', icon: 'flash', kind: 'essential' },
  { id: 'groceries', name: 'Groceries', icon: 'cart', kind: 'essential' },
  { id: 'food', name: 'Food & Drinks', icon: 'restaurant', kind: 'discretionary' },
  { id: 'coffee', name: 'Coffee', icon: 'cafe', kind: 'discretionary', parentId: 'food' },
  { id: 'transport', name: 'Transportation', icon: 'car', kind: 'essential' },
  { id: 'shopping', name: 'Shopping', icon: 'bag-handle', kind: 'discretionary' },
  { id: 'entertainment', name: 'Entertainment', icon: 'film', kind: 'discretionary' },
  { id: 'healthcare', name: 'Healthcare', icon: 'medkit', kind: 'essential' },
  { id: 'insurance', name: 'Insurance', icon: 'shield-checkmark', kind: 'essential' },
  { id: 'education', name: 'Education', icon: 'school', kind: 'essential' },
  { id: 'family', name: 'Family', icon: 'people', kind: 'essential' },
  { id: 'subscriptions', name: 'Subscriptions', icon: 'repeat', kind: 'discretionary' },
  { id: 'travel', name: 'Travel', icon: 'airplane', kind: 'discretionary' },
  { id: 'giving', name: 'Giving & Donations', icon: 'heart', kind: 'discretionary' },
  { id: 'debt_fees', name: 'Debt Interest & Fees', icon: 'card', kind: 'essential' },
  { id: 'household', name: 'Household', icon: 'basket', kind: 'essential', parentId: 'groceries' },
  { id: 'other', name: 'Other', icon: 'ellipsis-horizontal', kind: 'discretionary' },
];

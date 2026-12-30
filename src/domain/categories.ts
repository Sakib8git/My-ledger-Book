import type { Category } from './types';

export const OTHERS_CATEGORY_ID = 'others';

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'food', name: 'Food', icon: 'food', isDefault: true },
  { id: 'shopping', name: 'Shopping', icon: 'shopping', isDefault: true },
  { id: 'transport', name: 'Transport', icon: 'transport', isDefault: true },
  { id: 'entertainment', name: 'Entertainment', icon: 'entertainment', isDefault: true },
  { id: 'bills', name: 'Bills', icon: 'bills', isDefault: true },
  { id: 'rent', name: 'House Rent', icon: 'rent', isDefault: true },
  { id: 'utilities', name: 'Utilities', icon: 'utilities', isDefault: true },
  { id: 'internet', name: 'Internet & Mobile', icon: 'internet', isDefault: true },
  { id: 'subscriptions', name: 'Subscriptions', icon: 'subscriptions', isDefault: true },
  { id: 'health', name: 'Health', icon: 'health', isDefault: true },
  { id: 'education', name: 'Education', icon: 'education', isDefault: true },
  { id: 'personal', name: 'Personal Care', icon: 'personal', isDefault: true },
  { id: 'family', name: 'Family & Gifts', icon: 'family', isDefault: true },
  { id: 'travel', name: 'Travel', icon: 'travel', isDefault: true },
  { id: OTHERS_CATEGORY_ID, name: 'Others', icon: 'others', isDefault: true },
];

export function categoryName(categories: Category[], id: string): string {
  return categories.find((c) => c.id === id)?.name ?? 'Uncategorised';
}

export const PAYMENT_METHODS = ['Cash', 'bKash', 'Nagad', 'Card', 'Bank transfer', 'Other'];

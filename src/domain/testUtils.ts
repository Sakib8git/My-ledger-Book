import { createEmptyData } from '../data/schema';
import type { OpContext } from './operations';
import type { FinanceData } from './types';

export const NOW = '2026-12-30T10:00:00.000Z';

export function ctx(today = '2026-12-30'): OpContext {
  return { now: NOW, today };
}

export function emptyData(): FinanceData {
  return createEmptyData(NOW);
}

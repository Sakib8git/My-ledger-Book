import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../domain/categories';
import { createEmptyData, normalizeData, SchemaError } from './schema';

describe('normalizeData', () => {
  it('round-trips valid data', () => {
    const data = createEmptyData('2026-12-30T00:00:00.000Z');
    expect(normalizeData(JSON.parse(JSON.stringify(data)))).toEqual(data);
  });

  it('drops malformed records and duplicate ids, keeps valid ones', () => {
    const result = normalizeData({
      schemaVersion: 1,
      expenses: [
        { id: 'a', amount: 100, categoryId: 'food', date: '2026-12-01', source: 'manual', status: 'paid' },
        { id: 'a', amount: 200, categoryId: 'food', date: '2026-12-02' }, // duplicate id
        { id: 'b', amount: -5, categoryId: 'food', date: '2026-12-01' }, // negative
        { id: 'c', amount: 50, categoryId: 'food', date: '2026-02-30' }, // impossible date
        'garbage',
      ],
      savingsTransactions: [{ id: 's', type: 'bonus', amount: 10, date: '2026-12-01' }],
    });
    expect(result.expenses.map((e) => e.id)).toEqual(['a']);
    expect(result.savingsTransactions).toHaveLength(0);
  });

  it('restores built-in categories that are missing', () => {
    const result = normalizeData({ schemaVersion: 1, categories: [{ id: 'cat_x', name: 'Pets' }] });
    expect(result.categories).toHaveLength(DEFAULT_CATEGORIES.length + 1);
  });

  it('rejects data from a newer version or non-objects', () => {
    expect(() => normalizeData({ schemaVersion: 99 })).toThrow(SchemaError);
    expect(() => normalizeData([1, 2, 3])).toThrow(SchemaError);
  });
});

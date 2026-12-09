import { describe, expect, it } from 'vitest';
import {
  addToShopping,
  attention,
  daysLeft,
  describeLeft,
  freshness,
  isISODate,
  parseQuantity,
  sortByExpiry,
  type PantryItem,
} from '../src/domain/pantry';

const item = (name: string, expires: string | null): PantryItem => ({
  id: name,
  name,
  quantity: 1,
  unit: '개',
  place: 'fridge',
  category: 'etc',
  expires,
  addedAt: '2026-11-01',
});

const TODAY = '2026-11-21';

describe('expiry maths', () => {
  it('counts calendar days, including across a month end', () => {
    expect(daysLeft('2026-11-21', TODAY)).toBe(0);
    expect(daysLeft('2026-11-24', TODAY)).toBe(3);
    expect(daysLeft('2026-12-01', TODAY)).toBe(10);
    expect(daysLeft('2026-11-20', TODAY)).toBe(-1);
    expect(daysLeft(null, TODAY)).toBeNull();
  });

  it('rejects dates that are not on the calendar', () => {
    expect(isISODate('2026-02-30')).toBe(false);
    expect(isISODate('2026-2-3')).toBe(false);
    expect(isISODate('2026-02-28')).toBe(true);
  });

  it('classifies and words the remaining time', () => {
    expect(freshness('2026-11-20', TODAY)).toBe('expired');
    expect(freshness('2026-11-21', TODAY)).toBe('soon');
    expect(freshness('2026-11-24', TODAY)).toBe('soon');
    expect(freshness('2026-11-25', TODAY)).toBe('ok');
    expect(freshness(null, TODAY)).toBe('none');
    expect(describeLeft('2026-11-21', TODAY)).toBe('오늘까지');
    expect(describeLeft('2026-11-19', TODAY)).toBe('2일 지남');
    expect(describeLeft('2026-11-23', TODAY)).toBe('2일 남음');
  });
});

describe('ordering and alerts', () => {
  const items = [item('b', null), item('a', '2026-11-30'), item('c', '2026-11-19'), item('d', '2026-11-22')];

  it('puts the soonest first and undated items last', () => {
    expect(sortByExpiry(items, TODAY).map((i) => i.name)).toEqual(['c', 'd', 'a', 'b']);
  });

  it('counts expired and soon separately', () => {
    expect(attention(items, TODAY)).toEqual({ expired: 1, soon: 1 });
  });
});

describe('shopping list', () => {
  it('does not add the same pending name twice, ignoring case and spacing', () => {
    const once = addToShopping([], '우유', '1');
    expect(addToShopping(once, ' 우유 ', '2')).toHaveLength(1);
  });

  it('allows re-adding something already bought', () => {
    const bought = [{ id: '1', name: '우유', done: true }];
    expect(addToShopping(bought, '우유', '2')).toHaveLength(2);
  });

  it('ignores blank names', () => {
    expect(addToShopping([], '   ', '1')).toEqual([]);
  });
});

describe('parseQuantity', () => {
  it('accepts non-negative numbers only', () => {
    expect(parseQuantity('2.5')).toBe(2.5);
    expect(parseQuantity('1,000')).toBe(1000);
    expect(parseQuantity('-1')).toBeNull();
    expect(parseQuantity('abc')).toBeNull();
  });
});

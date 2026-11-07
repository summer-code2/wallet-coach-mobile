/*
 * Ported from the original web project (/root/wallet-coach/tests) to prove the mobile app
 * computes the same answers from the same files. Assertions are unchanged; only the import
 * paths and the browser `File` (now a plain { name, bytes } SourceFile) differ.
 */
import { describe, expect, it } from 'vitest';
import { categoryPatterns, hasTimes } from '../src/domain/patterns';
import type { Transaction } from '../src/domain/transactions';

const cafe = (date: string, time?: string, amount = 3_500): Transaction => ({
  date,
  ...(time ? { time } : {}),
  merchant: '카페',
  category: '카페',
  amount,
  sourceRow: 1,
  sourceFile: 'a.csv',
  kind: 'spend',
});

/**
 * These are the facts behind the observation the user asked for:
 * "하루에 두번 카페 소비가 있는데 오전만 줄여보면 어떨까요?"
 */
describe('categoryPatterns', () => {
  const twiceADay = [
    cafe('2026-07-01', '08:10'),
    cafe('2026-07-01', '15:20'),
    cafe('2026-07-02', '08:05'),
    cafe('2026-07-02', '16:00'),
    cafe('2026-07-03', '08:30'),
    cafe('2026-07-04', '11:00'), // Saturday
  ];

  it('counts the days the user went twice', () => {
    const [pattern] = categoryPatterns(twiceADay);
    expect(pattern).toMatchObject({ category: '카페', count: 6, activeDays: 4, repeatDays: 2, mostInOneDay: 2 });
  });

  it('splits weekday from weekend', () => {
    const [pattern] = categoryPatterns(twiceADay);
    expect(pattern.weekdayCount).toBe(5);
    expect(pattern.weekendCount).toBe(1);
  });

  it('breaks the habit down by time of day and names the peak', () => {
    const [pattern] = categoryPatterns(twiceADay);
    // 08:10, 08:05, 08:30 and the 11:00 Saturday visit are all 오전; 15:20 and 16:00 are 오후.
    expect(pattern.peakBand).toMatchObject({ band: 'morning', count: 4 });
    expect(pattern.bands?.find((item) => item.band === 'afternoon')?.count).toBe(2);
    expect(pattern.bands?.reduce((sum, item) => sum + item.count, 0)).toBe(6);
  });

  it('reports no time breakdown when the statement carried no times', () => {
    // 현대카드's 이용대금명세서 has 이용일 and no clock, and the agents must not invent one.
    const untimed = [cafe('2026-07-01'), cafe('2026-07-01'), cafe('2026-07-02')];
    const [pattern] = categoryPatterns(untimed);
    expect(pattern.bands).toBeNull();
    expect(pattern.peakBand).toBeNull();
    // Everything that does not need a clock still works.
    expect(pattern).toMatchObject({ activeDays: 2, repeatDays: 1 });
    expect(hasTimes(untimed)).toBe(false);
  });

  it('still reports the day pattern when only some rows have a time', () => {
    const mixed = [cafe('2026-07-01', '08:10'), cafe('2026-07-01'), cafe('2026-07-02', '09:00')];
    const [pattern] = categoryPatterns(mixed);
    expect(pattern.repeatDays).toBe(1);
    expect(pattern.bands?.find((item) => item.band === 'morning')?.count).toBe(2);
    expect(hasTimes(mixed)).toBe(true);
  });

  it('ranks categories by money and leaves refunds out', () => {
    const rows: Transaction[] = [
      ...twiceADay,
      { ...cafe('2026-07-05'), category: '배달', merchant: '배민', amount: 90_000 },
      { ...cafe('2026-07-06'), category: '쇼핑', merchant: '쿠팡', amount: -50_000, kind: 'refund' },
    ];
    const patterns = categoryPatterns(rows);
    expect(patterns[0].category).toBe('배달');
    expect(patterns.some((item) => item.category === '쇼핑')).toBe(false);
  });

  it('returns nothing for an empty upload', () => {
    expect(categoryPatterns([])).toEqual([]);
  });
});

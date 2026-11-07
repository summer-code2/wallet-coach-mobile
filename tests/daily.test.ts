import { describe, expect, it } from 'vitest';
import { dailyMean, dailyTotals, peakDay } from '../src/domain/daily';
import type { Transaction } from '../src/domain/transactions';

/**
 * The per-day strip is the one analysis this app has that the web build did not, so it gets its
 * own tests rather than inheriting any. The behaviour worth pinning down is what it does with
 * gaps and with refunds, because both are where a spending chart usually starts lying.
 */

let row = 0;
const spend = (date: string, amount: number, extra: Partial<Transaction> = {}): Transaction => ({
  date,
  merchant: '가게',
  category: '카페',
  amount,
  sourceRow: (row += 1),
  sourceFile: 'test.csv',
  kind: 'spend',
  ...extra,
});

describe('dailyTotals', () => {
  it('returns one entry per calendar day, including days with nothing on them', () => {
    const days = dailyTotals([spend('2026-10-01', 5000), spend('2026-10-04', 3000)], {
      from: '2026-10-01',
      to: '2026-10-04',
    });

    expect(days.map((day) => day.date)).toEqual(['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04']);
    expect(days.map((day) => day.total)).toEqual([5000, 0, 0, 3000]);
    // A quiet day is a real observation about the month and must not be dropped.
    expect(days.map((day) => day.count)).toEqual([1, 0, 0, 1]);
  });

  it('sums several purchases on the same day', () => {
    const days = dailyTotals([spend('2026-10-01', 4500), spend('2026-10-01', 2500)], {
      from: '2026-10-01',
      to: '2026-10-01',
    });
    expect(days).toHaveLength(1);
    expect(days[0].total).toBe(7000);
    expect(days[0].count).toBe(2);
  });

  it('nets a refund against the day it lands on, and never shows a negative column', () => {
    const days = dailyTotals(
      [spend('2026-10-02', 12000), spend('2026-10-02', -12000, { kind: 'refund' })],
      { from: '2026-10-02', to: '2026-10-02' },
    );
    expect(days[0].total).toBe(0);
  });

  it('clamps a day that nets below zero rather than drawing a column downward', () => {
    const days = dailyTotals([spend('2026-10-02', -5000, { kind: 'refund' })], {
      from: '2026-10-02',
      to: '2026-10-02',
    });
    expect(days[0].total).toBe(0);
  });

  it('marks Saturday and Sunday', () => {
    // 2026-10-03 is a Saturday.
    const days = dailyTotals([spend('2026-10-02', 1000)], { from: '2026-10-02', to: '2026-10-05' });
    expect(days.map((day) => day.weekend)).toEqual([false, true, true, false]);
  });

  it('refuses a span no phone can draw legibly instead of squeezing it', () => {
    expect(dailyTotals([spend('2025-01-01', 1000)], { from: '2025-01-01', to: '2026-01-01' })).toEqual([]);
  });

  it('is empty without a period or without rows', () => {
    expect(dailyTotals([], { from: '2026-10-01', to: '2026-10-05' })).toEqual([]);
    expect(dailyTotals([spend('2026-10-01', 1000)], null)).toEqual([]);
  });
});

describe('peakDay and dailyMean', () => {
  const days = dailyTotals(
    [spend('2026-10-01', 10000), spend('2026-10-03', 30000), spend('2026-10-04', 20000)],
    { from: '2026-10-01', to: '2026-10-04' },
  );

  it('names the busiest single day', () => {
    expect(peakDay(days)?.date).toBe('2026-10-03');
    expect(peakDay(days)?.total).toBe(30000);
  });

  it('averages over every day of the period, not only the days with spending', () => {
    // 60,000 over four days — including the empty 10-02 — is 15,000, not 20,000.
    expect(dailyMean(days)).toBe(15_000);
  });

  it('has no peak and a zero mean when there is nothing to show', () => {
    expect(peakDay([])).toBeNull();
    expect(dailyMean([])).toBe(0);
  });
});

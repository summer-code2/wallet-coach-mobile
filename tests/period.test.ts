/*
 * Ported from the original web project (/root/wallet-coach/tests) to prove the mobile app
 * computes the same answers from the same files. Assertions are unchanged; only the import
 * paths and the browser `File` (now a plain { name, bytes } SourceFile) differ.
 */
import { describe, expect, it } from 'vitest';
import { daysBetween } from '../src/domain/format';
import { outlierSummary, splitByPeriod } from '../src/domain/period';
import { compareToIncome } from '../src/domain/profile';
import { analyzeTransactions, type Transaction } from '../src/domain/transactions';

const row = (date: string, amount = 10_000, merchant = '가게'): Transaction => ({
  date,
  merchant,
  category: '외식',
  amount,
  sourceRow: 1,
  sourceFile: 'a.csv',
  kind: 'spend',
});

/** n rows spread across a month, so a month looks like a real statement month. */
const month = (prefix: string, n: number, amount = 10_000) =>
  Array.from({ length: n }, (_, index) => row(`${prefix}-${String((index % 28) + 1).padStart(2, '0')}`, amount));

describe('splitByPeriod', () => {
  it('reproduces the reported bug: 할부 원거래일이 기간을 3월까지 늘린다', () => {
    // The real case: a 7~8월 statement (billed on the 25th, so it spans two calendar months)
    // that also lists the original purchase dates of instalments still being paid off.
    const transactions = [
      row('2026-03-14', 1_200_000, '가전매장'),
      row('2026-03-20', 600_000, '가구점'),
      ...month('2026-07', 40, 30_000),
      ...month('2026-08', 46, 30_000),
    ];

    const everything = analyzeTransactions(transactions);
    expect(everything.period).toEqual({ from: '2026-03-14', to: '2026-08-28' });

    const split = splitByPeriod(transactions);
    expect(split.period).toEqual({ from: '2026-07-01', to: '2026-08-28' });
    expect(split.outliers).toHaveLength(2);
    expect(split.months.filter((item) => !item.kept).map((item) => item.month)).toEqual(['2026-03']);
  });

  it('fixes the ratio the user saw, and reverses what it says', () => {
    // The user's actual shape: billed on the 25th, so one statement runs 07-25 ~ 08-24 and lands
    // in two calendar months. 258만원 of spending against 240만원 of pay, plus one instalment
    // row carrying its March purchase date.
    const days: string[] = [];
    for (let day = 25; day <= 31; day += 1) days.push(`2026-07-${day}`);
    for (let day = 1; day <= 24; day += 1) days.push(`2026-08-${String(day).padStart(2, '0')}`);
    const statement = Array.from({ length: 80 }, (_, index) => row(days[index % days.length], 32_250));

    const transactions = [row('2026-03-14', 300_000, '가전매장'), ...statement];

    // Before: min/max of every date, instalment included.
    const everything = analyzeTransactions(transactions);
    const stretched = daysBetween(everything.period!.from, everything.period!.to);
    const before = compareToIncome(everything.netTotal, 2_400_000, stretched)!;

    // After: the statement's own period, instalment set aside.
    const split = splitByPeriod(transactions);
    const inside = analyzeTransactions(split.kept);
    const after = compareToIncome(inside.netTotal, 2_400_000, daysBetween(split.period!.from, split.period!.to))!;

    expect(split.period).toEqual({ from: '2026-07-25', to: '2026-08-24' });
    expect(stretched).toBe(164);
    expect(inside.netTotal).toBe(2_580_000);

    // The bug did not just shift the number, it inverted the conclusion: spending that actually
    // exceeds this user's pay was being reported as a fifth of it.
    expect(before.ratio).toBeLessThan(0.3);
    expect(after.ratio).toBeGreaterThan(1);
    expect(after.monthlySpend).toBe(Math.round(2_580_000 * (30 / 31)));
    expect(after.monthlyLeftover).toBeLessThan(0);
  });

  it('keeps both calendar months of a statement billed mid-month', () => {
    const split = splitByPeriod([...month('2026-07', 20), ...month('2026-08', 25)]);
    expect(split.outliers).toHaveLength(0);
    expect(split.months.every((item) => item.kept)).toBe(true);
  });

  it('keeps a genuinely quiet month rather than discarding it', () => {
    // A light month is still a real month: 12 rows against 40 clears the 15% bar.
    const split = splitByPeriod([...month('2026-07', 40), ...month('2026-08', 12)]);
    expect(split.outliers).toHaveLength(0);
  });

  it('does not split when there is too little data to find a cluster', () => {
    const sparse = [row('2026-03-14'), row('2026-07-02'), row('2026-07-05')];
    const split = splitByPeriod(sparse);
    expect(split.outliers).toHaveLength(0);
    expect(split.kept).toHaveLength(3);
  });

  it('does not split a single month', () => {
    const split = splitByPeriod(month('2026-07', 30));
    expect(split.outliers).toHaveLength(0);
  });

  it('handles an empty upload', () => {
    expect(splitByPeriod([])).toMatchObject({ kept: [], outliers: [], period: null });
  });

  it('reports what it set aside, with the months named', () => {
    const transactions = [row('2026-03-14', 1_200_000), row('2026-04-02', 300_000), ...month('2026-07', 40)];
    const summary = outlierSummary(splitByPeriod(transactions))!;
    expect(summary).toMatchObject({ count: 2, total: 1_500_000, months: ['2026-03', '2026-04'] });
  });

  it('reports nothing when everything is inside the period', () => {
    expect(outlierSummary(splitByPeriod(month('2026-07', 30)))).toBeNull();
  });
});

describe('compareToIncome puts both sides on a monthly footing', () => {
  it('scales spending to a month rather than scaling income to the period', () => {
    const view = compareToIncome(2_580_000, 2_400_000, 59)!;
    expect(view.monthlyIncome).toBe(2_400_000);
    expect(view.monthlySpend).toBe(Math.round(2_580_000 * (30 / 59)));
    expect(view.monthlyLeftover).toBe(2_400_000 - view.monthlySpend);
    expect(view.ratio).toBeCloseTo(view.monthlySpend / 2_400_000, 10);
  });

  it('says the figure was scaled whenever it differs from the period total', () => {
    // Even one day off: the screen shows both numbers, so it has to explain why they differ.
    expect(compareToIncome(1_000_000, 2_400_000, 59)!.scaled).toBe(true);
    expect(compareToIncome(1_000_000, 2_400_000, 31)!.scaled).toBe(true);
    expect(compareToIncome(1_000_000, 2_400_000, 30)!.scaled).toBe(false);
  });

  it('reports spending past pay rather than clamping it', () => {
    const view = compareToIncome(3_000_000, 2_400_000, 30)!;
    expect(view.ratio).toBeGreaterThan(1);
    expect(view.monthlyLeftover).toBeLessThan(0);
  });

  it('returns nothing without pay', () => {
    expect(compareToIncome(1_000_000, null, 30)).toBeNull();
    expect(compareToIncome(1_000_000, 0, 30)).toBeNull();
  });
});

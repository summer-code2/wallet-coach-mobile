/*
 * Ported from the original web project (/root/wallet-coach/tests) to prove the mobile app
 * computes the same answers from the same files. Assertions are unchanged; only the import
 * paths and the browser `File` (now a plain { name, bytes } SourceFile) differ.
 */
import { describe, expect, it } from 'vitest';
import { daysBetween } from '../src/domain/format';
import { splitByPeriod, thinMonths } from '../src/domain/period';
import { compareToIncome, type Profile } from '../src/domain/profile';
import { buildSummary } from '../src/domain/summary';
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

const profile = (monthlyIncome: number | null): Profile => ({
  monthlyIncome,
  excluded: {},
  labels: {},
  rules: [],
  sharePerPerson: 0,
});

/** n rows spread across a month, so a month looks like a real statement month. */
const month = (prefix: string, n: number, amount = 10_000) =>
  Array.from({ length: n }, (_, index) => row(`${prefix}-${String((index % 28) + 1).padStart(2, '0')}`, amount));

describe('splitByPeriod', () => {
  /*
    The contract changed here, deliberately, and this block is the record of both halves.

    It used to EXCLUDE months that looked like instalment history, which fixed a real and badly
    wrong figure — a 7~8월 statement stretched to 3월~8월 reported 19% of income for someone
    whose card bill exceeded their pay. It also meant the app analysed less than it was handed,
    with no way for the user to tell. The owner's call was explicit: analyse the whole upload.

    So nothing is dropped, the padded months are *named* instead, and the one derived figure
    that cannot survive a stretched range — the income ratio — is withheld rather than shown
    wrong. The tests below pin all three of those.
  */

  it('keeps every transaction, including the instalment rows', () => {
    const transactions = [
      row('2026-03-14', 1_200_000, '가전매장'),
      row('2026-03-20', 600_000, '가구점'),
      ...month('2026-07', 40, 30_000),
      ...month('2026-08', 46, 30_000),
    ];

    const split = splitByPeriod(transactions);
    expect(split.kept).toHaveLength(transactions.length);
    expect(split.outliers).toHaveLength(0);
    // The period is the whole uploaded range, not a cluster inside it.
    expect(split.period).toEqual({ from: '2026-03-14', to: '2026-08-28' });
  });

  it('names the padded month instead of deleting it', () => {
    const transactions = [
      row('2026-03-14', 1_200_000, '가전매장'),
      row('2026-03-20', 600_000, '가구점'),
      ...month('2026-07', 40, 30_000),
      ...month('2026-08', 46, 30_000),
    ];

    const thin = thinMonths(splitByPeriod(transactions))!;
    expect(thin).toMatchObject({ count: 2, total: 1_800_000, months: ['2026-03'] });
  });

  it('withholds the income ratio when the range is padded', () => {
    /* The figure this protects: 2,580,000원 over a 164-day span is 472,000원 a month and 20% of
       pay, when the truth is a month of spending that exceeds it. Suppressed, with the caveat
       naming the month, rather than printed. */
    const transactions = [row('2026-03-14', 300_000, '가전매장'), ...month('2026-07', 40, 64_500)];
    const split = splitByPeriod(transactions);
    const summary = buildSummary(analyzeTransactions(split.kept), profile(2_400_000), {
      fileCount: 1,
      skippedRows: 0,
      excludedTotal: 0,
      thin: thinMonths(split),
    });

    expect(summary.income).toBeNull();
    expect(summary.caveats.some((caveat) => caveat.label.includes('2026-03'))).toBe(true);
  });

  it('shows the income ratio for an ordinary single-month upload', () => {
    const split = splitByPeriod(month('2026-07', 40, 64_500));
    const summary = buildSummary(analyzeTransactions(split.kept), profile(2_400_000), {
      fileCount: 1,
      skippedRows: 0,
      excludedTotal: 0,
      thin: thinMonths(split),
    });

    expect(summary.income).not.toBeNull();
    expect(summary.income!.ratio).toBeGreaterThan(1);
  });

  it('calls nothing thin in a statement billed mid-month', () => {
    const split = splitByPeriod([...month('2026-07', 20), ...month('2026-08', 25)]);
    expect(thinMonths(split)).toBeNull();
  });

  it('calls a genuinely quiet month ordinary', () => {
    // 12 rows against 40 clears the 15% bar; a light month is still a real month.
    expect(thinMonths(splitByPeriod([...month('2026-07', 40), ...month('2026-08', 12)]))).toBeNull();
  });

  it('judges nothing when there is too little data', () => {
    const sparse = [row('2026-03-14'), row('2026-07-02'), row('2026-07-05')];
    const split = splitByPeriod(sparse);
    expect(split.kept).toHaveLength(3);
    expect(thinMonths(split)).toBeNull();
  });

  it('judges nothing in a single month', () => {
    expect(thinMonths(splitByPeriod(month('2026-07', 30)))).toBeNull();
  });

  it('handles an empty upload', () => {
    expect(splitByPeriod([])).toMatchObject({ kept: [], outliers: [], period: null });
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

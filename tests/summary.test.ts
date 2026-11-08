/*
 * Ported from the original web project (/root/wallet-coach/tests) to prove the mobile app
 * computes the same answers from the same files. Assertions are unchanged; only the import
 * paths and the browser `File` (now a plain { name, bytes } SourceFile) differ.
 */
import { describe, expect, it } from 'vitest';
import { applyProfile, emptyProfile, type Profile } from '../src/domain/profile';
import { buildSummary } from '../src/domain/summary';
import { analyzeTransactions, type Transaction } from '../src/domain/transactions';

const row = (overrides: Partial<Transaction> = {}): Transaction => ({
  date: '2026-10-05',
  merchant: '스타벅스 강남점',
  category: '카페',
  amount: 5500,
  sourceRow: 2,
  sourceFile: 'a.csv',
  kind: 'spend',
  ...overrides,
});

const month: Transaction[] = [
  row({ date: '2026-10-01', amount: 5500, sourceRow: 2 }),
  row({ date: '2026-10-08', amount: 5500, sourceRow: 3 }),
  row({ date: '2026-10-15', amount: 5500, sourceRow: 4 }),
  row({ date: '2026-10-10', category: '배달', merchant: '배달의민족', amount: 24000, sourceRow: 5 }),
  row({ date: '2026-10-20', category: '배달', merchant: '배달의민족', amount: 21000, sourceRow: 6 }),
  row({ date: '2026-10-30', category: '장보기', merchant: '이마트', amount: 67400, sourceRow: 7 }),
];

const summaryOf = (transactions: Transaction[], profile: Profile = emptyProfile(), options = {}) =>
  buildSummary(analyzeTransactions(transactions), profile, {
    fileCount: 1,
    skippedRows: 0,
    excludedTotal: 0,
    ...options,
  });

describe('buildSummary', () => {
  it('ranks categories by spend and gives each a share of the total', () => {
    const summary = summaryOf(month);
    expect(summary.netTotal).toBe(128900);
    expect(summary.categories.map((item) => item.category)).toEqual(['장보기', '배달', '카페']);
    expect(summary.top).toMatchObject({ category: '장보기', total: 67400 });
    // Shares must add up to the whole.
    expect(summary.categories.reduce((sum, item) => sum + item.share, 0)).toBeCloseTo(1, 10);
  });

  it('reports the average cost of one occurrence per category', () => {
    const summary = summaryOf(month);
    expect(summary.categories.find((item) => item.category === '카페')?.unitAmount).toBe(5500);
    expect(summary.categories.find((item) => item.category === '배달')?.unitAmount).toBe(22500);
  });

  it('scales a short period up to a monthly pace instead of understating it', () => {
    const fortnight = month.map((item, index) => ({ ...item, date: `2026-10-${String(index + 1).padStart(2, '0')}` }));
    const summary = summaryOf(fortnight);
    expect(summary.period).toMatchObject({ from: '2026-10-01', to: '2026-10-06', days: 6 });
    // 128,900원 over 6 days reads as a much larger month.
    expect(summary.monthlyPace).toBe(Math.round(128900 * (30 / 6)));
  });

  it('groups repeated spending by category and drops merchant names', () => {
    const summary = summaryOf(month);
    const cafe = summary.repeated.find((item) => item.category === '카페');
    expect(cafe).toEqual({ category: '카페', count: 3, total: 16500 });
    expect(JSON.stringify(summary.repeated)).not.toContain('스타벅스');
  });

  it('does not let a refund produce a negative share', () => {
    const withRefund = [...month, row({ date: '2026-10-31', category: '쇼핑', merchant: '쿠팡', amount: -30000, sourceRow: 8, kind: 'refund' })];
    const summary = summaryOf(withRefund);
    expect(summary.categories.every((item) => item.share >= 0)).toBe(true);
    expect(summary.categories.map((item) => item.category)).not.toContain('쇼핑');
  });
});

describe('미분류 is treated as a gap, not a category', () => {
  const withUnknown = [...month, row({ category: '미분류', merchant: '알수없음', amount: 200000, sourceRow: 9 })];

  it('never names 미분류 as 가장 많이 쓴 곳, even when it is the largest', () => {
    const summary = summaryOf(withUnknown);
    // 200,000원 beats every real category, but it is not a place the user spent money.
    expect(summary.unclassified?.total).toBe(200000);
    expect(summary.top?.category).toBe('장보기');
  });

  it('pins 미분류 to the end of the ranking', () => {
    expect(summaryOf(withUnknown).categories.at(-1)?.category).toBe('미분류');
  });

  it('reports no 미분류 bucket when everything is classified', () => {
    expect(summaryOf(month).unclassified).toBeNull();
  });
});

describe('buildSummary caveats', () => {
  it('warns when 미분류 takes a big share', () => {
    const summary = summaryOf([...month, row({ category: '미분류', merchant: '알수없음', amount: 90000, sourceRow: 9 })]);
    expect(summary.caveats.some((item) => item.label.includes('분류하지 못한 지출'))).toBe(true);
  });

  it('stays quiet when 미분류 is a rounding error', () => {
    const summary = summaryOf([...month, row({ category: '미분류', merchant: '알수없음', amount: 1000, sourceRow: 9 })]);
    expect(summary.caveats.some((item) => item.label.includes('분류하지 못한 지출'))).toBe(false);
  });

  it('names a month that looks like instalment history, without removing it', () => {
    const summary = summaryOf(month, emptyProfile(), {
      thin: { count: 2, total: 1_800_000, months: ['2026-03'] },
    });
    const caveat = summary.caveats.find((item) => item.label.includes('2026-03'));
    expect(caveat?.detail).toContain('할부');
    // The point of the rewrite: it says the rows were kept, not that they were dropped.
    expect(caveat?.detail).toContain('그대로 포함');
    // And the one figure that cannot survive a padded range is withheld.
    expect(summary.income).toBeNull();
  });

  it('surfaces skipped rows, duplicate charges and a short period', () => {
    const duplicated = [...month, row({ date: '2026-10-01', amount: 5500, sourceRow: 20 })];
    const summary = summaryOf(duplicated, emptyProfile(), { skippedRows: 3 });
    const labels = summary.caveats.map((item) => item.label);
    expect(labels).toContain('읽지 못한 행 3개');
    expect(labels.some((label) => label.includes('같은 결제로 보이는 행'))).toBe(true);
  });

  it('reports nothing when the data is clean', () => {
    expect(summaryOf(month).caveats).toEqual([]);
  });
});

describe('applyProfile', () => {
  it('removes a merchant the user marked as a work expense, with its full value', () => {
    const profile: Profile = { ...emptyProfile(), excluded: { 이마트: 'business' } };
    const result = applyProfile(month, profile);
    expect(result.kept).toHaveLength(5);
    expect(result.excludedTotal).toBe(67400);
    expect(result.excluded[0].reason).toBe('business');
    expect(analyzeTransactions(result.kept).netTotal).toBe(128900 - 67400);
  });

  it('applies a manual category label to every row of that merchant', () => {
    const unlabelled = [
      row({ category: '미분류', merchant: '동네카페', amount: 4000, sourceRow: 2 }),
      row({ category: '미분류', merchant: '동네카페', amount: 4500, sourceRow: 3 }),
    ];
    const result = applyProfile(unlabelled, { ...emptyProfile(), labels: { 동네카페: '카페' } });
    expect(result.kept.every((item) => item.category === '카페')).toBe(true);
  });

  it('leaves everything alone for an empty profile', () => {
    const result = applyProfile(month, emptyProfile());
    expect(result.kept).toEqual(month);
    expect(result.excludedTotal).toBe(0);
  });
});

describe('share of income', () => {
  it('expresses each category as a share of one month of pay', () => {
    const summary = summaryOf(month, { ...emptyProfile(), monthlyIncome: 2_800_000 });
    const period = summary.periodDays;
    const grocery = summary.categories.find((item) => item.category === '장보기')!;
    expect(grocery.shareOfIncome).toBeCloseTo((67400 * (30 / period)) / 2_800_000, 10);
  });

  it('leaves the share null when pay was not shared', () => {
    expect(summaryOf(month).categories.every((item) => item.shareOfIncome === null)).toBe(true);
  });

  it('builds the monthly income view from the same figures', () => {
    const summary = summaryOf(month, { ...emptyProfile(), monthlyIncome: 2_800_000 });
    expect(summary.income?.monthlySpend).toBe(summary.monthlyPace);
    expect(summary.income?.monthlyIncome).toBe(2_800_000);
  });
});

import { describe, expect, it } from 'vitest';
import { extractMock } from '../src/ocr/mock';
import { captureCaveats, reconcile, toTransactions } from '../src/ocr/reconcile';
import type { ExtractedRow } from '../src/ocr/types';
import { analyzeTransactions } from '../src/domain/transactions';

/**
 * The image route's real logic.
 *
 * Only the extractor is stubbed; everything tested here runs unchanged whatever produces the
 * rows. These are the failures that would be invisible on screen and fatal to the analysis: a
 * category subtotal counted as spending, a scroll overlap counted twice, and a half-captured
 * month presented as a whole one.
 */

let serial = 0;
const row = (over: Partial<ExtractedRow> = {}): ExtractedRow => ({
  id: `r${(serial += 1)}`,
  kind: 'transaction',
  confidence: 0.95,
  sourceImage: 0,
  date: '2026-10-05',
  time: '12:00',
  merchant: '가게',
  amount: 10_000,
  ...over,
});

describe('what counts as spending', () => {
  it('never adds a category subtotal to the transactions', () => {
    /* 현대카드's 소비분류 screen shows "카페 50,600원" directly above the café purchases that
       make it up. Counting both doubles the month. */
    const result = reconcile([
      row({ merchant: '스타벅스', amount: 5_500 }),
      row({ merchant: '메가커피', amount: 2_000, date: '2026-10-06' }),
      row({ kind: 'categoryTotal', label: '카페', amount: 7_500, merchant: undefined, date: undefined }),
    ]);

    expect(result.transactions).toHaveLength(2);
    expect(result.transactionSum).toBe(7_500);
    expect(result.categoryTotals).toHaveLength(1);
  });

  it('never adds the month total to the transactions', () => {
    const result = reconcile([
      row({ amount: 10_000 }),
      row({ kind: 'monthTotal', label: '10월 이용금액', amount: 10_000, merchant: undefined, date: undefined }),
    ]);
    expect(result.transactions).toHaveLength(1);
    expect(result.transactionSum).toBe(10_000);
    expect(result.monthTotal?.label).toBe('10월 이용금액');
  });

  it('drops a row that is missing what makes it a purchase', () => {
    const result = reconcile([
      row({ amount: undefined }),
      row({ merchant: undefined, date: '2026-10-06' }),
      row({ date: undefined, merchant: '가게2' }),
      row({ merchant: '제대로된가게', date: '2026-10-07' }),
    ]);
    expect(result.transactions.map((item) => item.merchant)).toEqual(['제대로된가게']);
  });
});

describe('overlapping captures', () => {
  it('counts a purchase that appears in two images once', () => {
    const result = reconcile([
      row({ sourceImage: 0, merchant: 'GS25', amount: 3_100, confidence: 0.9 }),
      row({ sourceImage: 1, merchant: 'GS25', amount: 3_100, confidence: 0.97 }),
    ]);

    expect(result.transactions).toHaveLength(1);
    expect(result.duplicates).toHaveLength(1);
    // The clearer read wins, so the surviving row is the one the user is most likely to accept.
    expect(result.transactions[0].confidence).toBe(0.97);
    expect(result.duplicates[0].dropped.confidence).toBe(0.9);
  });

  it('keeps two genuinely separate purchases at the same shop', () => {
    // Two coffees at the same café on the same day is not a double charge — the clock says so.
    const result = reconcile([
      row({ merchant: '스타벅스', amount: 5_500, time: '08:10' }),
      row({ merchant: '스타벅스', amount: 5_500, time: '15:50' }),
    ]);
    expect(result.transactions).toHaveLength(2);
    expect(result.duplicates).toHaveLength(0);
  });

  it('ignores spacing differences when matching', () => {
    const result = reconcile([
      row({ merchant: '스타벅스 역삼점' }),
      row({ merchant: '스타벅스역삼점', sourceImage: 1 }),
    ]);
    expect(result.transactions).toHaveLength(1);
  });
});

describe('totals check', () => {
  const withTotal = (total: number, ...amounts: number[]) =>
    reconcile([
      ...amounts.map((amount, index) => row({ amount, date: `2026-10-${String(index + 1).padStart(2, '0')}` })),
      { ...row({ kind: 'monthTotal', amount: total, merchant: undefined, date: undefined }), label: '10월' },
    ]);

  it('reports a clean capture as whole', () => {
    const result = withTotal(30_000, 10_000, 20_000);
    expect(result.gap).toBe(0);
    expect(result.partial).toBe(false);
  });

  it('flags a month that is clearly short', () => {
    const result = withTotal(100_000, 10_000, 20_000);
    expect(result.gap).toBe(70_000);
    expect(result.partial).toBe(true);
  });

  it('tolerates a small shortfall rather than crying wolf', () => {
    // 500원 off a 100,000원 month is a rounding read, not a missing transaction.
    const result = withTotal(100_000, 99_500);
    expect(result.partial).toBe(false);
  });

  it('does not flag reading more than the stated total', () => {
    /* The subtotals themselves can be partially captured. Reading above them is a different
       problem and not a reason to hedge the coaching. */
    const result = withTotal(10_000, 10_000, 20_000);
    expect(result.gap).toBeLessThan(0);
    expect(result.partial).toBe(false);
  });

  it('falls back to the category subtotals when no month figure was read', () => {
    const result = reconcile([
      row({ amount: 5_000 }),
      { ...row({ kind: 'categoryTotal', amount: 4_000, merchant: undefined, date: undefined }), label: '카페' },
      { ...row({ kind: 'categoryTotal', amount: 6_000, merchant: undefined, date: undefined }), label: '배달' },
    ]);
    expect(result.statedTotal).toBe(10_000);
    expect(result.partial).toBe(true);
  });

  it('says nothing when there is nothing to compare against', () => {
    const result = reconcile([row({ amount: 5_000 })]);
    expect(result.statedTotal).toBeNull();
    expect(result.gap).toBeNull();
    expect(result.partial).toBe(false);
  });
});

describe('what the coaches are told about the capture', () => {
  it('passes a shortfall through as a caveat', () => {
    const result = reconcile([
      row({ amount: 30_000 }),
      { ...row({ kind: 'monthTotal', amount: 100_000, merchant: undefined, date: undefined }), label: '10월' },
    ]);
    const caveats = captureCaveats(result);
    expect(caveats.join(' ')).toContain('70,000원');
    expect(caveats.join(' ')).toContain('누락');
  });

  it('mentions mixed months', () => {
    const result = reconcile([row({ date: '2026-09-20' }), row({ date: '2026-10-05' })]);
    expect(captureCaveats(result).join(' ')).toContain('2026-09');
  });

  it('says nothing when the capture is clean', () => {
    const result = reconcile([row({ amount: 10_000, confidence: 0.99 })]);
    expect(captureCaveats(result)).toEqual([]);
  });
});

describe('handing over to the analysis engine', () => {
  it('keeps the card company label separate from the app category', () => {
    const [transaction] = toTransactions([row({ issuerCategory: '카페', merchant: '스타벅스' })], '캡처');
    expect(transaction.issuerCategory).toBe('카페');
    expect(transaction.category).toBe('카페');
  });

  it('leaves a row with no card label as 미분류 rather than inventing one', () => {
    const [transaction] = toTransactions([row({ issuerCategory: undefined })], '캡처');
    expect(transaction.category).toBe('미분류');
    expect(transaction.issuerCategory).toBeUndefined();
  });

  it('produces rows the existing engine can analyse unchanged', () => {
    const result = reconcile([
      row({ merchant: '스타벅스', amount: 5_500, issuerCategory: '카페', date: '2026-10-01' }),
      row({ merchant: '배달의민족', amount: 23_400, issuerCategory: '배달', date: '2026-10-02' }),
      { ...row({ kind: 'categoryTotal', amount: 5_500, merchant: undefined, date: undefined }), label: '카페' },
    ]);

    const analysis = analyzeTransactions(toTransactions(result.transactions, '캡처'));
    expect(analysis.spendTotal).toBe(28_900);
    expect(analysis.categories.map((item) => item.category).sort()).toEqual(['배달', '카페']);
    expect(analysis.period).toEqual({ from: '2026-10-01', to: '2026-10-02' });
  });
});

describe('the demo extractor', () => {
  it('labels itself as a stub so no screen can present it as a real read', async () => {
    const extraction = await extractMock([{ name: 'a.png' }]);
    expect(extraction.source).toBe('mock');
  });

  it('includes the cases the reconciler exists for', async () => {
    const extraction = await extractMock([{ name: 'a.png' }, { name: 'b.png' }, { name: 'c.png' }]);
    const result = reconcile(extraction.rows);

    expect(result.duplicates.length).toBeGreaterThan(0);
    expect(result.categoryTotals.length).toBeGreaterThan(0);
    expect(result.monthTotal).not.toBeNull();
    expect(result.uncertain.length).toBeGreaterThan(0);
    // The fixture represents a month that was mostly, but not entirely, captured.
    expect(result.partial).toBe(true);
  });

  it('never opens the images it is given', async () => {
    // The stub takes only names; there is no uri in its input type at all.
    const extraction = await extractMock([{ name: '내역.png' }]);
    expect(extraction.images).toEqual(['내역.png']);
  });
});

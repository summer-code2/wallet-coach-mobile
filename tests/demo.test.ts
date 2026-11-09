import { describe, expect, it } from 'vitest';
import { DEMO_FILE_NAME, demoStatementFile, isDemoData } from '../src/domain/demo';
import { parseTransactionFile, type ParseResult } from '../src/domain/parse-file';
import { analyzeTransactions } from '../src/domain/transactions';
import { buildSummary } from '../src/domain/summary';
import { emptyProfile } from '../src/domain/profile';

/**
 * The example statement, which is the first thing most visitors will ever see working.
 *
 * It enters through the ordinary file parser rather than as a ready-made list of transactions,
 * which is what makes it a demo of the real product — and what makes it able to break silently
 * when the parser changes. Hence this file: if the columns stop being detected, or the dates
 * stop normalising, the home screen's one-tap tour would land on an empty analysis and nobody
 * would find out from a type error.
 */

/** The same arguments the app passes after reading one file. */
const summaryOf = (result: ParseResult) =>
  buildSummary(analyzeTransactions(result.transactions), emptyProfile(), {
    fileCount: 1,
    skippedRows: 0,
    excludedTotal: 0,
  });

const parseDemo = async (): Promise<ParseResult> => {
  const { result } = await parseTransactionFile(demoStatementFile());
  if (!result) throw new Error('the demo statement did not parse');
  return result;
};

describe('the example statement', () => {
  it('parses every row, with no column question to answer', async () => {
    const result = await parseDemo();

    expect(result.transactions).toHaveLength(105);
    expect(result.skipped).toHaveLength(0);
    /* Detected, not guessed at: a demo that opened the column-mapping screen would be asking the
       visitor to do the very work the demo exists to skip. */
    expect(result.mapping.date).toBeGreaterThanOrEqual(0);
    expect(result.mapping.merchant).toBeGreaterThanOrEqual(0);
    expect(result.mapping.amount).toBeGreaterThanOrEqual(0);
  });

  it('is one whole month, so the period logic has something real to say', async () => {
    const { transactions } = await parseDemo();
    const dates = transactions.map((row) => row.date).sort();

    expect(dates[0]).toBe('2026-11-01');
    expect(dates.at(-1)).toBe('2026-11-30');
  });

  it('classifies everything, so the analysis is not mostly 미분류', async () => {
    const summary = summaryOf(await parseDemo());

    expect(summary.unclassified?.share ?? 0).toBeLessThan(0.05);
  });

  /*
    The point of the fixture, pinned.

    배달 has to be the thing worth proposing a change to, 교통 has to be a daily fixed cost the
    advice leaves alone, and 카페 has to be a pile of small repeats that is real but smaller than
    배달 — that contrast is what the four roles were built to navigate. If a future edit flattens
    it, the demo still "works" and quietly stops being worth showing.
  */
  it('gives the coaches something true to find', async () => {
    const summary = summaryOf(await parseDemo());
    const named = (category: string) => summary.categories.find((item) => item.category === category);

    expect(named('배달')?.count).toBe(18);
    expect(named('카페')?.count).toBe(24);
    expect(named('교통')?.count).toBe(21);
    expect(named('배달')!.total).toBeGreaterThan(named('카페')!.total);
  });

  /*
    The size is the point, and it is the thing most likely to be lost in a later edit. A month
    this app can say something useful about is a month somebody actually lives: the previous
    fixture was a third of a million won and produced advice worth 7,367원, which made the whole
    consultation read as a toy.
  */
  it('is a month the size of a real one', async () => {
    const summary = summaryOf(await parseDemo());
    expect(summary.netTotal).toBeGreaterThan(1_500_000);
  });
});

describe('labelling', () => {
  it('knows the example when it is loaded', async () => {
    const result = await parseDemo();
    expect(result.files).toContain(DEMO_FILE_NAME);
    expect(isDemoData(result)).toBe(true);
  });

  it('says no for a real statement, and for nothing at all', () => {
    expect(isDemoData(null)).toBe(false);
    expect(isDemoData({ files: ['11월 이용내역.csv'] } as ParseResult)).toBe(false);
  });
});

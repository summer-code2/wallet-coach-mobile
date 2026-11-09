import { describe, expect, it } from 'vitest';
import {
  QUICKSTART_FILE_NAME,
  quickstartMonth,
  quickstartTotal,
  type QuickAnswers,
} from '../src/domain/quickstart';
import { analyzeTransactions } from '../src/domain/transactions';
import { buildSummary } from '../src/domain/summary';
import { emptyProfile } from '../src/domain/profile';
import { isEstimatedData } from '../src/domain/demo';
import type { ParseResult } from '../src/domain/parse-file';

/**
 * The month built from three answers.
 *
 * It is the first thing most people will ever see this app do, and every figure in it is
 * arithmetic rather than an observation — which is exactly why it needs pinning. A wrong
 * frequency here does not throw; it produces a plausible month that is quietly wrong, and the
 * consultation argues about it in perfect confidence.
 */
const answers = (over: Partial<QuickAnswers> = {}): QuickAnswers => ({
  배달: 'often',
  카페: 'daily',
  extras: [],
  ...over,
});

const summaryOf = (rows: ReturnType<typeof quickstartMonth>) =>
  buildSummary(analyzeTransactions(rows), emptyProfile(), { fileCount: 1, skippedRows: 0, excludedTotal: 0 });

describe('the estimated month', () => {
  it('turns each answer into the number of times it names', () => {
    const rows = quickstartMonth(answers(), '2026-11');
    const times = (category: string) => rows.filter((row) => row.category === category).length;

    /* 주 3~4번 and 거의 매일, as the labels say. */
    expect(times('배달')).toBe(15);
    expect(times('카페')).toBe(26);
  });

  it('leaves out what the user says they do not do', () => {
    const rows = quickstartMonth(answers({ 배달: 'none' }), '2026-11');
    expect(rows.filter((row) => row.category === '배달')).toHaveLength(0);
  });

  it('adds only the extras that were chosen', () => {
    const rows = quickstartMonth(answers({ extras: ['택시'] }), '2026-11');
    const categories = new Set(rows.map((row) => row.category));

    expect(categories.has('택시')).toBe(true);
    expect(categories.has('쇼핑')).toBe(false);
  });

  /*
    The commute is in every estimate whether or not anyone asked about it, and that is the
    point: the consultation can only be seen declining to cut a fixed cost if there is one. A
    plan that proposes giving up the bus is the clearest sign a coach stopped paying attention.
  */
  it('always includes the fixed costs nobody is asked about', () => {
    const rows = quickstartMonth(answers({ 배달: 'none', 카페: 'none' }), '2026-11');
    const categories = new Set(rows.map((row) => row.category));

    expect(categories.has('교통')).toBe(true);
    expect(categories.has('통신')).toBe(true);
    expect(rows.length).toBeGreaterThan(0);
  });

  it('stays inside the month it was asked for', () => {
    const rows = quickstartMonth(answers(), '2026-11');
    for (const row of rows) expect(row.date).toMatch(/^2026-11-(0[1-9]|[12]\d|30)$/);
  });

  it('adds up to a month somebody could live', () => {
    const total = quickstartTotal(quickstartMonth(answers(), '2026-11'));
    expect(total).toBeGreaterThan(400_000);
    expect(total).toBeLessThan(3_000_000);
  });

  it('produces an analysis the coaches can actually argue over', () => {
    const summary = summaryOf(quickstartMonth(answers({ extras: ['외식'] }), '2026-11'));

    expect(summary.categories.length).toBeGreaterThanOrEqual(4);
    expect(summary.unclassified?.share ?? 0).toBeLessThan(0.05);
    expect(summary.netTotal).toBeGreaterThan(0);
  });
});

describe('labelling', () => {
  it('is never mistaken for somebody real spending', () => {
    expect(isEstimatedData({ files: [QUICKSTART_FILE_NAME] } as ParseResult)).toBe(true);
    expect(isEstimatedData({ files: ['11월 이용내역.csv'] } as ParseResult)).toBe(false);
  });

  it('marks every row with where it came from', () => {
    for (const row of quickstartMonth(answers(), '2026-11')) {
      expect(row.sourceFile).toBe(QUICKSTART_FILE_NAME);
    }
  });
});

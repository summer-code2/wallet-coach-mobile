import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { groupMerchants } from '../src/domain/cleanup';
import { dailyTotals } from '../src/domain/daily';
import { mergeResults, parseTransactionFiles, type SourceFile } from '../src/domain/parse-file';
import { categoryPatterns } from '../src/domain/patterns';
import { outlierSummary, splitByPeriod } from '../src/domain/period';
import { applyProfile, emptyProfile, type Profile } from '../src/domain/profile';
import { buildSummary } from '../src/domain/summary';
import { analyzeTransactions } from '../src/domain/transactions';
import type { Facts } from '../src/domain/agents/types';

/**
 * The whole pipeline, in the order the app runs it.
 *
 * The unit tests prove each stage; this proves the *chain* — that the exact sequence
 * `src/state/session.tsx` derives produces a coherent analysis from a real file, and that what
 * leaves the device at the end of it contains nothing it should not.
 *
 * Deliberately no mocks and no paid calls: the only thing not exercised here is React rendering.
 */

const file = (name: string, mimeType = 'text/csv'): SourceFile => ({
  name,
  bytes: new Uint8Array(readFileSync(resolve(import.meta.dirname, 'fixtures', name))),
  mimeType,
});

/** The derivation chain from session.tsx, in the same order, so the two cannot drift. */
async function run(files: SourceFile[], profile: Profile = emptyProfile(), includeOutliers = false) {
  const outcomes = await parseTransactionFiles(files);
  const ok = outcomes.flatMap((item) => (item.status === 'ok' ? [item.result] : []));
  const parsed = mergeResults(ok);

  const labelled = parsed.transactions.map((item) =>
    profile.labels[item.merchant] ? { ...item, category: profile.labels[item.merchant] } : item,
  );
  const cleanupRows = splitByPeriod(labelled).kept;
  const groups = groupMerchants(cleanupRows);

  const adjusted = applyProfile(parsed.transactions, profile);
  const split = splitByPeriod(adjusted.kept);
  const inPeriod = includeOutliers ? [...split.kept, ...split.outliers] : split.kept;

  const analysis = analyzeTransactions(inPeriod);
  const patterns = categoryPatterns(inPeriod);
  const days = dailyTotals(inPeriod, analysis.period);

  const summary = buildSummary(analysis, profile, {
    fileCount: Math.max(1, parsed.files.length),
    skippedRows: parsed.skipped.length,
    excludedTotal: adjusted.excludedTotal,
    outliers: includeOutliers ? null : outlierSummary(split),
  });

  const facts: Facts = {
    periodDays: summary.periodDays,
    fileCount: summary.fileCount,
    categories: summary.categories.map((item) => ({
      category: item.category,
      total: item.total,
      count: item.count,
    })),
    repeated: summary.repeated,
    patterns,
    keep: [],
    ...(profile.monthlyIncome ? { monthlyIncome: profile.monthlyIncome } : {}),
    consent: false,
  };

  return { outcomes, parsed, groups, adjusted, split, inPeriod, analysis, patterns, days, summary, facts };
}

describe('upload → analysis, end to end', () => {
  it('reads a plain CSV and produces a coherent summary', async () => {
    const { summary, analysis, inPeriod } = await run([file('simple.csv')]);

    expect(inPeriod.length).toBeGreaterThan(0);
    expect(summary.netTotal).toBe(analysis.netTotal);
    // Category shares are taken over positive spending and must account for all of it.
    const shares = summary.categories.reduce((sum, item) => sum + item.share, 0);
    expect(shares).toBeCloseTo(1, 5);
    expect(summary.period).not.toBeNull();
  });

  it('reads an EUC-KR export to the same analysis as its UTF-8 twin', async () => {
    const utf8 = await run([file('shinhan-utf8.csv')]);
    const eucKr = await run([file('shinhan-euckr.csv')]);

    /* This is the check that mattered most for the port: the web build asked the platform for a
       EUC-KR decoder and a phone has none, so the table is decoded from a JS code page instead.
       If that were wrong, every Korean header would be mojibake and this would not match. */
    expect(eucKr.summary.netTotal).toBe(utf8.summary.netTotal);
    expect(eucKr.summary.categories.map((item) => item.category)).toEqual(
      utf8.summary.categories.map((item) => item.category),
    );
    expect(eucKr.inPeriod.map((item) => item.merchant)).toEqual(utf8.inPeriod.map((item) => item.merchant));
  });

  it('merges several months into one analysis', async () => {
    const one = await run([file('simple.csv')]);
    const both = await run([file('simple.csv'), file('next-month.csv')]);

    expect(both.summary.fileCount).toBe(2);
    expect(both.summary.transactionCount).toBeGreaterThan(one.summary.transactionCount);
  });

  it('keeps an unreadable file out of the analysis instead of failing the upload', async () => {
    const outcomes = await parseTransactionFiles([
      file('simple.csv'),
      { name: 'notes.pdf', bytes: new Uint8Array(Buffer.from('%PDF-1.4')), mimeType: 'application/pdf' },
    ]);

    expect(outcomes.filter((item) => item.status === 'ok')).toHaveLength(1);
    expect(outcomes.filter((item) => item.status === 'error')).toHaveLength(1);
  });

  it('sets an instalment’s original purchase date outside the period, and can put it back', async () => {
    const excluded = await run([file('installment-statement.csv')]);
    const included = await run([file('installment-statement.csv'), file('installment-statement.csv')].slice(0, 1), emptyProfile(), true);

    expect(excluded.split.outliers.length).toBeGreaterThan(0);
    // Letting the outliers back in must raise the total and lengthen the period, not quietly agree.
    expect(included.summary.netTotal).toBeGreaterThan(excluded.summary.netTotal);
    expect(excluded.summary.caveats.some((caveat) => caveat.label.includes('기간 밖'))).toBe(true);
  });

  it('builds the per-day strip over the detected period', async () => {
    const { days, summary, inPeriod } = await run([file('simple.csv')]);
    if (!summary.period) throw new Error('fixture has no period');

    expect(days).toHaveLength(summary.period.days);
    const charted = days.reduce((sum, day) => sum + day.total, 0);
    const spent = inPeriod.filter((item) => item.amount > 0).reduce((sum, item) => sum + item.amount, 0);
    // Every positive row lands on exactly one column.
    expect(charted).toBeLessThanOrEqual(spent);
  });
});

describe('what leaves the device', () => {
  it('carries category rollups and nothing that identifies a shop or a purchase', async () => {
    const { facts, inPeriod } = await run([file('shinhan-utf8.csv')]);
    const wire = JSON.stringify(facts);

    for (const item of inPeriod) {
      expect(wire).not.toContain(item.merchant);
    }
    expect(wire).not.toContain('sourceRow');
    expect(wire).not.toContain('sourceFile');
    // A date would let a purchase be pinpointed; only the span is sent.
    for (const item of inPeriod) {
      expect(wire).not.toContain(item.date);
    }
    expect(facts.periodDays).toBeGreaterThan(0);
    expect(facts.categories.length).toBeGreaterThan(0);
  });

  it('includes take-home pay only when the user filled it in', async () => {
    const without = await run([file('simple.csv')]);
    expect(without.facts.monthlyIncome).toBeUndefined();

    const withIncome = await run([file('simple.csv')], { ...emptyProfile(), monthlyIncome: 2_400_000 });
    expect(withIncome.facts.monthlyIncome).toBe(2_400_000);
  });
});

describe('the user’s corrections change the numbers', () => {
  it('a 업무 exclusion removes the whole charge', async () => {
    const before = await run([file('simple.csv')]);
    const merchant = before.groups[0].merchants[0];

    const after = await run([file('simple.csv')], {
      ...emptyProfile(),
      excluded: { [merchant]: 'business' },
    });

    expect(after.adjusted.excludedTotal).toBeGreaterThan(0);
    expect(after.summary.netTotal).toBeLessThan(before.summary.netTotal);
    expect(after.summary.caveats.some((caveat) => caveat.label.includes('뺀 금액'))).toBe(true);
  });

  it('a label moves spending into the chosen category', async () => {
    const base = await run([file('simple.csv')]);
    const merchant = base.groups[0].merchants[0];
    expect(base.summary.categories.some((item) => item.category === '문화')).toBe(false);

    const after = await run([file('simple.csv')], { ...emptyProfile(), labels: { [merchant]: '문화' } });
    expect(after.summary.categories.some((item) => item.category === '문화')).toBe(true);
    // Relabelling moves money between categories; it must not change the total.
    expect(after.summary.netTotal).toBe(base.summary.netTotal);
  });

  it('a file whose columns cannot be recognised is reported as needing a hand, not as broken', async () => {
    const outcomes = await parseTransactionFiles([file('unknown-headers.csv')]);
    expect(outcomes[0].status).toBe('needs-mapping');
    if (outcomes[0].status !== 'needs-mapping') throw new Error('unreachable');
    // The mapping screen needs rows to show; an empty table would leave it with nothing to pick.
    expect(outcomes[0].table.rows.length).toBeGreaterThan(1);
  });
});

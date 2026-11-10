import { describe, expect, it } from 'vitest';
import { currentMonth, expandTotals, typicalUnit } from '../src/ocr/expand';
import type { ExtractedRow } from '../src/ocr/types';

/**
 * Rebuilding a month from a card app's front page.
 *
 * The amounts here are real — read off the user's own card app — and the counts are arithmetic.
 * That makes this the one place in the app where a claim the coaches reason from ("18번
 * 반복됐다") is produced by a division, so the division is pinned: a quiet change to a unit
 * price moves every repetition figure in every consultation that started this way.
 */
const total = (label: string, amount: number): ExtractedRow => ({
  id: label,
  kind: 'categoryTotal',
  confidence: 0.9,
  sourceImage: 0,
  label,
  amount,
});

const derived = (rows: ExtractedRow[]) => rows.filter((row) => row.id.startsWith('derived-'));

describe('expanding a front page', () => {
  it('turns a category total into purchases that add back up to it', () => {
    const rows = expandTotals([total('배달', 440_000)], '2026-11');
    const 배달 = derived(rows).filter((row) => row.merchant === '배달');

    expect(배달.length).toBeGreaterThan(1);
    const sum = 배달.reduce((running, row) => running + (row.amount ?? 0), 0);
    /* Rounding per row, so exact equality is not available — but it must not drift. */
    expect(Math.abs(sum - 440_000)).toBeLessThan(배달.length);
  });

  it('reads the count off the price of the thing, not off a constant', () => {
    const rows = expandTotals([total('배달', 440_000), total('카페', 96_000)], '2026-11');
    const count = (merchant: string) => derived(rows).filter((row) => row.merchant === merchant).length;

    /* 440,000원 of delivery is about twenty orders; 96,000원 of coffee is about twenty cups. */
    expect(count('배달')).toBe(20);
    expect(count('카페')).toBe(20);
  });

  it('matches the card company spelling rather than demanding our own', () => {
    expect(typicalUnit('식음료')).toBe(typicalUnit('외식'));
    expect(typicalUnit('대중교통')).toBe(2900);
    /* An unrecognised category is still money that was spent. */
    expect(typicalUnit('반려동물')).toBeGreaterThan(0);
  });

  it('keeps a fixed monthly charge as one charge', () => {
    const rows = expandTotals([total('통신요금', 66_000)], '2026-11');
    expect(derived(rows)).toHaveLength(1);
  });

  /* A count past forty says more about the division than about anybody's month, and the coaches
     would reason from it as if it were observed. */
  it('refuses to claim a category repeated a hundred times', () => {
    const rows = expandTotals([total('카페', 2_000_000)], '2026-11');
    expect(derived(rows).length).toBeLessThanOrEqual(40);
  });

  it('leaves the totals in place so the reading can be checked against them', () => {
    const rows = expandTotals([total('배달', 440_000)], '2026-11');
    expect(rows.filter((row) => row.kind === 'categoryTotal')).toHaveLength(1);
  });

  it('ignores a total with no figure rather than inventing one', () => {
    const rows = expandTotals([{ ...total('쇼핑', 0), amount: undefined }], '2026-11');
    expect(derived(rows)).toHaveLength(0);
  });

  it('places every derived row inside the month it was given', () => {
    const rows = derived(expandTotals([total('배달', 440_000)], '2026-11'));
    for (const row of rows) expect(row.date).toMatch(/^2026-11-\d{2}$/);
  });

  /* Below the review threshold, because nobody read these off anything. */
  it('marks derived rows as the ones worth checking', () => {
    for (const row of derived(expandTotals([total('배달', 440_000)], '2026-11'))) {
      expect(row.confidence).toBeLessThan(0.7);
    }
  });

  it('describes this month, since the page says 이번 달', () => {
    expect(currentMonth(new Date('2026-03-15T00:00:00Z'))).toBe('2026-03');
  });
});

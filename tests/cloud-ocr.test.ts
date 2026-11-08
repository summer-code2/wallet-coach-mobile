import { describe, expect, it } from 'vitest';
import { resolveYears } from '../src/ocr/years';
import { planSlices, MAX_SLICES } from '../src/ocr/slicing';
import type { ExtractedRow } from '../src/ocr/types';
import type { PickedImage } from '../src/native/images';

/**
 * The two pieces of the image path that are pure arithmetic, and therefore the two that can be
 * tested without spending anything.
 *
 * Everything else about reading a screenshot needs a model and a picture. These do not, and
 * they are where the failures are silent: a slice plan that is one short loses the bottom of
 * someone's statement without saying so, and a year filled in wrongly files October's spending
 * under the wrong month, where it quietly stops being counted in the period at all.
 */

const row = (over: Partial<ExtractedRow> = {}): ExtractedRow => ({
  id: 'r',
  kind: 'transaction',
  confidence: 0.95,
  sourceImage: 0,
  amount: 1000,
  ...over,
});

const image = (width: number, height: number): PickedImage => ({
  uri: 'file:///x.jpg',
  name: 'x.jpg',
  width,
  height,
});

describe('resolveYears', () => {
  it('takes the year from another row of the same import', () => {
    const out = resolveYears([row({ date: '2026-10-01' }), row({ date: '0000-10-14' })]);
    expect(out[1].date).toBe('2026-10-14');
  });

  it('keeps a row that already has a year untouched', () => {
    const out = resolveYears([row({ date: '2024-03-09', confidence: 0.9 })]);
    expect(out[0]).toEqual(expect.objectContaining({ date: '2024-03-09', confidence: 0.9 }));
  });

  it('prefers the year most of the rows agree on', () => {
    const out = resolveYears([
      row({ date: '2026-10-01' }),
      row({ date: '2026-10-02' }),
      // One misread year must not relabel the statement.
      row({ date: '2020-10-03' }),
      row({ date: '0000-10-04' }),
    ]);
    expect(out[3].date).toBe('2026-10-04');
  });

  it('falls back to a past year and marks the row for review', () => {
    const next = new Date();
    next.setDate(next.getDate() + 20);
    const monthDay = next.toISOString().slice(5, 10);

    const out = resolveYears([row({ date: `0000-${monthDay}` })]);
    // A statement records money already spent, so the resolved date cannot be in the future.
    expect(new Date(out[0].date as string).getTime()).toBeLessThan(Date.now());
    // And it is a deduction, not a reading, so the user is asked about it.
    expect(out[0].confidence).toBeLessThanOrEqual(0.5);
  });

  it('leaves a row with no date at all alone', () => {
    const out = resolveYears([row({ kind: 'monthTotal', date: undefined, label: '10월' })]);
    expect(out[0].date).toBeUndefined();
  });
});

describe('planSlices', () => {
  it('does not cut an image that already fits', () => {
    expect(planSlices([image(1000, 1200)])).toEqual({ count: 1, truncated: false });
  });

  it('counts by stride, not by naive division', () => {
    /* Pieces overlap, so each one after the first advances less than its own height. Dividing
       height by slice height under-counts and silently drops the end of the statement. */
    const plan = planSlices([image(1000, 4000)]);
    expect(plan.count).toBe(Math.ceil((4000 - 180) / (1300 - 180)));
    expect(plan.truncated).toBe(false);
  });

  it('accounts for the downscale before counting', () => {
    // 2000 wide halves to 1000, so 2600 tall becomes 1300 — one piece, not two.
    expect(planSlices([image(2000, 2600)])).toEqual({ count: 1, truncated: false });
  });

  it('caps a runaway capture and says that it did', () => {
    const plan = planSlices([image(1000, 40_000)]);
    expect(plan.count).toBe(MAX_SLICES);
    expect(plan.truncated).toBe(true);
  });

  it('adds up across several images', () => {
    expect(planSlices([image(1000, 1200), image(1000, 1200)]).count).toBe(2);
  });
});

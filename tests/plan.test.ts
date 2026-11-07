/*
 * Ported from the original web project (/root/wallet-coach/tests) to prove the mobile app
 * computes the same answers from the same files. Assertions are unchanged; only the import
 * paths and the browser `File` (now a plain { name, bytes } SourceFile) differ.
 */
import { describe, expect, it } from 'vitest';
import {
  calculateSavings,
  comparePeriods,
  evaluatePlan,
  planDiff,
  priced,
  samePlan,
  sameFigures,
  type Plan,
  type Proposal,
} from '../src/domain/plan';
import { analyzeTransactions, type Transaction } from '../src/domain/transactions';

const proposal = (overrides: Partial<Proposal> = {}): Proposal => ({
  category: '카페',
  action: '주 2회는 집에서 커피 내려 마시기',
  cadence: 'week',
  frequency: 2,
  unitAmount: 5500,
  replacementCost: 500,
  ...overrides,
});

const row = (overrides: Partial<Transaction> = {}): Transaction => ({
  date: '2026-10-05',
  merchant: '스타벅스',
  category: '카페',
  amount: 5500,
  sourceRow: 2,
  sourceFile: 'a.csv',
  kind: 'spend',
  ...overrides,
});

describe('calculateSavings', () => {
  it('nets the replacement cost off each occurrence', () => {
    // (5500 - 500) x 2 x 52
    expect(calculateSavings(proposal())).toEqual({ weekly: 10000, monthly: 43333, annual: 520000 });
  });

  it('scales a monthly cadence by 12, not 52', () => {
    const savings = calculateSavings(proposal({ cadence: 'month', frequency: 1, replacementCost: 0 }));
    expect(savings.annual).toBe(5500 * 12);
    expect(savings.monthly).toBe(5500);
  });

  it('never returns a negative saving when the replacement costs more', () => {
    const savings = calculateSavings(proposal({ unitAmount: 3000, replacementCost: 9000 }));
    expect(savings).toEqual({ weekly: 0, monthly: 0, annual: 0 });
  });

  it('is the only source of money figures: the same inputs always give the same number', () => {
    expect(priced(proposal()).savings).toEqual(calculateSavings(proposal()));
  });
});

describe('samePlan', () => {
  it('spots a plan that came back with only the wording changed', () => {
    expect(samePlan(proposal(), proposal({ action: '커피는 집에서 내려 마시기' }))).toBe(false);
    expect(samePlan(proposal(), proposal())).toBe(true);
  });

  it('spots a plan whose numbers actually changed', () => {
    expect(samePlan(proposal(), proposal({ frequency: 1 }))).toBe(false);
  });
});

describe('sameFigures', () => {
  /**
   * The coach is told to keep the approved numbers and reword the action, so a figures question
   * — "do the reviewer's checks describe the plan on screen?" — must not be answered by
   * comparing prose. The report flagged a pinned plan as unreviewed on a rewording alone.
   */
  it('ignores a rewording that left every number where it was', () => {
    expect(sameFigures(proposal(), proposal({ action: '커피는 집에서 내려 마시기' }))).toBe(true);
  });

  it('still separates plans whose numbers differ', () => {
    expect(sameFigures(proposal(), proposal({ frequency: 1 }))).toBe(false);
    expect(sameFigures(proposal(), proposal({ unitAmount: 9_000 }))).toBe(false);
    expect(sameFigures(proposal(), proposal({ category: '편의점' }))).toBe(false);
  });
});

describe('comparePeriods', () => {
  const before = analyzeTransactions([
    row({ amount: 5500 }),
    row({ amount: 5500, sourceRow: 3 }),
    row({ category: '배달', merchant: '배달의민족', amount: 24000, sourceRow: 4 }),
  ]);
  const after = analyzeTransactions([
    row({ date: '2026-11-05', amount: 5500, sourceFile: 'b.csv' }),
    row({ date: '2026-11-06', category: '배달', merchant: '배달의민족', amount: 24000, sourceFile: 'b.csv', sourceRow: 3 }),
  ]);
  const plan: Plan = priced(proposal({ frequency: 1, unitAmount: 5500, replacementCost: 0 }));

  it('reports the observed drop per category and puts the planned category first', () => {
    const rows = comparePeriods(before, after, [plan]);
    expect(rows[0]).toMatchObject({ category: '카페', before: 11000, after: 5500, actualReduction: 5500 });
    expect(rows[0].plan).not.toBeNull();
    expect(rows.find((item) => item.category === '배달')).toMatchObject({ actualReduction: 0, plan: null });
  });

  it('judges the outcome against the plan\'s monthly target, not against zero', () => {
    const rows = comparePeriods(before, after, [plan]);
    const cafe = rows.find((item) => item.category === '카페')!;
    // Target is 5500 x 1 x 52 / 12 = 23,833원/월; a 5,500원 drop is progress, not success.
    expect(cafe.plan!.savings.monthly).toBe(23833);
    expect(evaluatePlan(cafe)).toBe('improved');
  });

  it('calls it achieved only when the drop reaches the monthly target', () => {
    const modest: Plan = priced(proposal({ cadence: 'month', frequency: 1, unitAmount: 5000, replacementCost: 0 }));
    const rows = comparePeriods(before, after, [modest]);
    expect(evaluatePlan(rows.find((item) => item.category === '카페')!)).toBe('achieved');
  });

  it('calls it missed when spending went up', () => {
    const rows = comparePeriods(after, before, [plan]);
    expect(evaluatePlan(rows.find((item) => item.category === '카페')!)).toBe('missed');
  });

  it('returns no outcome for a category with no plan', () => {
    const rows = comparePeriods(before, after, []);
    expect(evaluatePlan(rows[0])).toBeNull();
  });
});

describe('planDiff proves a re-proposal actually changed something', () => {
  const base: Proposal = {
    category: '카페',
    action: '주 2회는 커피를 사지 않기',
    cadence: 'week',
    frequency: 2,
    unitAmount: 5_500,
    replacementCost: 0,
  };

  it('reports nothing when the strategist only reworded its sentence', () => {
    // The failure this catches: a rejection answered with a paraphrase. An empty diff is what
    // the UI shows as "바뀐 것이 없습니다", instead of letting it pass as a revision.
    expect(planDiff(base, { ...base })).toEqual([]);
  });

  it('names each changed field in the words the screen already uses', () => {
    const revised = { ...base, frequency: 1, replacementCost: 1_000 };
    expect(planDiff(base, revised)).toEqual([
      { label: '횟수', from: '주 2회', to: '주 1회' },
      { label: '대체 비용', from: '0원', to: '1,000원' },
    ]);
  });

  it('catches a switch to a different category', () => {
    const moved = { ...base, category: '배달' };
    expect(planDiff(base, moved)[0]).toEqual({ label: '대상', from: '카페', to: '배달' });
  });

  it('counts a changed cadence as a change of 횟수', () => {
    expect(planDiff(base, { ...base, cadence: 'month' })).toEqual([
      { label: '횟수', from: '주 2회', to: '월 2회' },
    ]);
  });
});

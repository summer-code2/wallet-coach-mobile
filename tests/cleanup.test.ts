/*
 * Ported from the original web project (/root/wallet-coach/tests) to prove the mobile app
 * computes the same answers from the same files. Assertions are unchanged; only the import
 * paths and the browser `File` (now a plain { name, bytes } SourceFile) differ.
 */
import { describe, expect, it } from 'vitest';
import { focusGroups, groupMerchants, merchantStem, similarUnlabelled } from '../src/domain/cleanup';
import {
  applyProfile,
  DEFAULT_SHARE_PER_PERSON,
  emptyProfile,
  matchesRule,
  type Profile,
  type Rule,
} from '../src/domain/profile';
import { analyzeTransactions, extractTime, isWeekend, timeBand, type Transaction } from '../src/domain/transactions';

const row = (overrides: Partial<Transaction> = {}): Transaction => ({
  date: '2026-07-02', // a Thursday
  merchant: '스타벅스 강남점',
  category: '카페',
  amount: 5_500,
  sourceRow: 2,
  sourceFile: 'a.csv',
  kind: 'spend',
  ...overrides,
});

const rule = (overrides: Partial<Rule> = {}): Rule => ({
  id: 'r1',
  text: '평일 점심에 2만원 넘게 쓴 건 정산',
  when: { dayType: 'weekday', bands: ['lunch'], minAmount: 20_000 },
  action: 'settled',
  ...overrides,
});

/* ------------------------------------------------------------------ */

describe('merchantStem collapses branches', () => {
  it('treats a brand and its branches as one thing', () => {
    expect(merchantStem('GS25 역삼점')).toBe('GS25');
    expect(merchantStem('GS25 선릉점')).toBe('GS25');
    expect(merchantStem('스타벅스  강남점')).toBe('스타벅스');
  });

  it('leaves a single-token name whole', () => {
    // 통계청구내매점 is not a branch of 통계청구내.
    expect(merchantStem('통계청구내매점')).toBe('통계청구내매점');
    expect(merchantStem('배달의민족')).toBe('배달의민족');
  });

  it('ignores a company-form prefix that would otherwise group everyone together', () => {
    expect(merchantStem('(주)우아한형제들')).toBe('(주)우아한형제들'.replace('(주)', ''));
    expect(merchantStem('㈜카카오 판교')).toBe('카카오');
    expect(merchantStem('주식회사 토스 강남')).toBe('토스');
  });
});

describe('groupMerchants', () => {
  const transactions = [
    row({ merchant: 'GS25 역삼점', category: '편의점', amount: 4_000 }),
    row({ merchant: 'GS25 선릉점', category: '편의점', amount: 6_000 }),
    row({ merchant: '통계청구내매점', category: '미분류', amount: 3_000 }),
    row({ merchant: '통계청구내매점', category: '미분류', amount: 2_000 }),
    row({ merchant: '이마트 성수점', category: '장보기', amount: 67_400 }),
  ];

  it('collapses branches into one row with a combined total', () => {
    const groups = groupMerchants(transactions);
    const convenience = groups.find((group) => group.key === 'GS25')!;
    expect(convenience).toMatchObject({ total: 10_000, count: 2, category: '편의점' });
    expect(convenience.merchants).toEqual(['GS25 역삼점', 'GS25 선릉점']);
    expect(convenience.label).toContain('외 2곳');
  });

  it('shows the full name when a merchant has no siblings', () => {
    expect(groupMerchants(transactions).find((group) => group.key === '통계청구내매점')?.label).toBe('통계청구내매점');
  });

  it('marks a group as unclassified and ranks every group by money', () => {
    const groups = groupMerchants(transactions);
    expect(groups[0].key).toBe('이마트');
    expect(groups.find((group) => group.key === '통계청구내매점')?.unclassified).toBe(true);
    expect(groups.find((group) => group.key === 'GS25')?.unclassified).toBe(false);
  });

  it('takes the dominant category by money, not by row count', () => {
    const mixed = [
      row({ merchant: '마트 A점', category: '미분류', amount: 1_000 }),
      row({ merchant: '마트 A점', category: '미분류', amount: 1_000 }),
      row({ merchant: '마트 B점', category: '장보기', amount: 90_000 }),
    ];
    expect(groupMerchants(mixed)[0].category).toBe('장보기');
  });

  it('leaves refunds out — there is nothing to classify about a cancellation', () => {
    const groups = groupMerchants([...transactions, row({ merchant: '쿠팡', amount: -30_000, kind: 'refund' })]);
    expect(groups.some((group) => group.key === '쿠팡')).toBe(false);
  });
});

describe('focusGroups keeps the list finishable', () => {
  const many = Array.from({ length: 30 }, (_, index) =>
    row({ merchant: `가게${index}`, category: '외식', amount: index === 0 ? 500_000 : 1_000 }),
  );

  it('stops once the remaining rows stop moving the total', () => {
    const { focus, rest } = focusGroups(groupMerchants(many));
    // One 500,000원 merchant already covers more than 80% of the spending.
    expect(focus).toHaveLength(1);
    expect(rest.length).toBe(29);
  });

  it('always keeps unclassified rows in focus, however small', () => {
    const withUnknown = [...many, row({ merchant: '알수없는곳', category: '미분류', amount: 500 })];
    const { focus } = focusGroups(groupMerchants(withUnknown));
    expect(focus.some((group) => group.key === '알수없는곳')).toBe(true);
  });

  it('caps the focus list even when the money is spread thin', () => {
    const even = Array.from({ length: 40 }, (_, index) => row({ merchant: `가게${index}`, amount: 10_000 }));
    const { focus } = focusGroups(groupMerchants(even));
    expect(focus.length).toBeLessThanOrEqual(12);
  });

  it('loses nothing — focus and rest together are every group', () => {
    const groups = groupMerchants(many);
    const { focus, rest } = focusGroups(groups);
    expect(focus.length + rest.length).toBe(groups.length);
  });
});

describe('similarUnlabelled spreads one lesson across lookalikes', () => {
  it('offers the other 매점 once the user names one as 카페', () => {
    const groups = groupMerchants([
      row({ merchant: '통계청구내매점', category: '미분류', amount: 3_000 }),
      row({ merchant: '본관구내매점', category: '미분류', amount: 2_000 }),
      row({ merchant: '이마트 성수점', category: '장보기', amount: 60_000 }),
    ]);
    const taught = groups.find((group) => group.key === '통계청구내매점')!;
    expect(similarUnlabelled(groups, taught).map((group) => group.key)).toEqual(['본관구내매점']);
  });

  it('does not touch a group that is already classified', () => {
    const groups = groupMerchants([
      row({ merchant: '통계청구내매점', category: '미분류', amount: 3_000 }),
      row({ merchant: '본관구내매점', category: '카페', amount: 2_000 }),
    ]);
    const taught = groups.find((group) => group.key === '통계청구내매점')!;
    expect(similarUnlabelled(groups, taught)).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */

describe('duplicate detection uses the clock time when there is one', () => {
  it('does not call two purchases at different times a duplicate', () => {
    const twoCoffees = [
      row({ merchant: '통계청구내매점', amount: 2_500, time: '08:10' }),
      row({ merchant: '통계청구내매점', amount: 2_500, time: '15:50', sourceRow: 3 }),
    ];
    expect(analyzeTransactions(twoCoffees).duplicateGroups).toHaveLength(0);
  });

  it('still catches a genuine double charge at the same instant', () => {
    const doubled = [
      row({ merchant: 'CU 선릉점', amount: 3_300, time: '12:01' }),
      row({ merchant: 'CU 선릉점', amount: 3_300, time: '12:01', sourceRow: 3 }),
    ];
    expect(analyzeTransactions(doubled).duplicateGroups).toHaveLength(1);
  });

  it('falls back to date and amount when the statement has no times', () => {
    const untimed = [row({ merchant: 'CU 선릉점', amount: 3_300 }), row({ merchant: 'CU 선릉점', amount: 3_300, sourceRow: 3 })];
    expect(analyzeTransactions(untimed).duplicateGroups).toHaveLength(1);
  });
});

describe('time and day, when the statement carries them', () => {
  it('reads a clock time out of 이용일시 and ignores a bare date', () => {
    expect(extractTime('2026-07-02 08:15:00')).toBe('08:15');
    expect(extractTime('2026-07-02T19:04')).toBe('19:04');
    expect(extractTime('2026-07-02')).toBeNull();
    expect(extractTime('2026-07-02 25:00')).toBeNull();
  });

  it('buckets times into the bands people talk about', () => {
    expect(timeBand('08:15')).toBe('morning');
    expect(timeBand('12:30')).toBe('lunch');
    expect(timeBand('16:00')).toBe('afternoon');
    expect(timeBand('20:00')).toBe('evening');
    expect(timeBand('02:00')).toBe('night');
    expect(timeBand(undefined)).toBeNull();
  });

  it('knows a weekend from a weekday', () => {
    expect(isWeekend('2026-07-04')).toBe(true); // Saturday
    expect(isWeekend('2026-07-02')).toBe(false);
  });
});

describe('matchesRule', () => {
  it('matches the sentence the user actually typed', () => {
    expect(matchesRule(row({ time: '12:30', amount: 24_000 }), rule())).toBe(true);
  });

  it('respects every condition it was given', () => {
    expect(matchesRule(row({ time: '12:30', amount: 18_000 }), rule())).toBe(false); // under the amount
    expect(matchesRule(row({ time: '19:00', amount: 24_000 }), rule())).toBe(false); // wrong band
    expect(matchesRule(row({ date: '2026-07-04', time: '12:30', amount: 24_000 }), rule())).toBe(false); // weekend
  });

  it('does not apply a time rule to a statement with no times', () => {
    // Without a clock time the rule cannot be shown to apply, so it is not applied.
    expect(matchesRule(row({ amount: 24_000 }), rule())).toBe(false);
  });

  it('matches on category and merchant text', () => {
    const byCategory = rule({ when: { categories: ['주유'] }, action: 'business' });
    expect(matchesRule(row({ category: '주유' }), byCategory)).toBe(true);
    expect(matchesRule(row({ category: '카페' }), byCategory)).toBe(false);

    const byName = rule({ when: { merchantContains: '스타벅스' }, action: 'business' });
    expect(matchesRule(row(), byName)).toBe(true);
    expect(matchesRule(row({ merchant: '이디야 역삼' }), byName)).toBe(false);
  });

  it('never matches on an empty condition', () => {
    // An unconditional rule would silently remove the whole statement.
    expect(matchesRule(row(), rule({ when: {} }))).toBe(false);
  });
});

/* ------------------------------------------------------------------ */

describe('applyProfile: 업무 removes everything, 정산 keeps one share', () => {
  const profile = (overrides: Partial<Profile> = {}): Profile => ({ ...emptyProfile(), ...overrides });

  it('removes a work expense in full', () => {
    const result = applyProfile([row({ merchant: '주유소', amount: 80_000 })], profile({ excluded: { 주유소: 'business' } }));
    expect(result.kept).toHaveLength(0);
    expect(result.excludedTotal).toBe(80_000);
    expect(result.excluded[0]).toMatchObject({ reason: 'business', removed: 80_000, retained: 0 });
  });

  it('keeps only the user\'s own share of a settled bill', () => {
    // Five people, 100,000원. Removing one share instead would leave 90,000원 as personal spending.
    const result = applyProfile([row({ merchant: '고깃집', amount: 100_000 })], profile({ excluded: { 고깃집: 'settled' } }));
    expect(result.kept).toHaveLength(1);
    expect(result.kept[0].amount).toBe(DEFAULT_SHARE_PER_PERSON);
    expect(result.excludedTotal).toBe(100_000 - DEFAULT_SHARE_PER_PERSON);
    expect(result.excluded[0]).toMatchObject({ retained: DEFAULT_SHARE_PER_PERSON });
  });

  it('honours an adjusted share', () => {
    const result = applyProfile(
      [row({ merchant: '고깃집', amount: 100_000 })],
      profile({ excluded: { 고깃집: 'settled' }, sharePerPerson: 12_000 }),
    );
    expect(result.kept[0].amount).toBe(12_000);
  });

  it('leaves a settled bill smaller than one share untouched', () => {
    const result = applyProfile(
      [row({ merchant: '김밥집', amount: 8_000 })],
      profile({ excluded: { 김밥집: 'settled' } }),
    );
    expect(result.kept[0].amount).toBe(8_000);
    expect(result.excludedTotal).toBe(0);
  });

  it('applies a rule to the rows the lists did not cover', () => {
    const transactions = [
      row({ merchant: '고깃집', time: '12:30', amount: 60_000 }),
      row({ merchant: '카페', time: '12:30', amount: 5_000 }),
    ];
    const result = applyProfile(transactions, profile({ rules: [rule()] }));
    expect(result.excluded).toHaveLength(1);
    expect(result.excluded[0].rule?.text).toContain('정산');
    expect(result.kept.map((item) => item.amount)).toEqual([DEFAULT_SHARE_PER_PERSON, 5_000]);
  });

  it('lets a ticked box win over a rule', () => {
    const transactions = [row({ merchant: '고깃집', time: '12:30', amount: 60_000 })];
    const result = applyProfile(transactions, profile({ excluded: { 고깃집: 'business' }, rules: [rule()] }));
    expect(result.excluded[0].reason).toBe('business');
    expect(result.excluded[0].rule).toBeUndefined();
    expect(result.kept).toHaveLength(0);
  });

  it('never touches a refund', () => {
    const transactions = [row({ merchant: '고깃집', amount: -60_000, kind: 'refund' })];
    const result = applyProfile(transactions, profile({ excluded: { 고깃집: 'settled' } }));
    expect(result.kept).toHaveLength(1);
    expect(result.excludedTotal).toBe(0);
  });

  it('applies labels before rules, so a rule can match on the corrected category', () => {
    const byCategory = rule({ when: { categories: ['카페'] }, action: 'business' });
    const result = applyProfile(
      [row({ merchant: '통계청구내매점', category: '미분류', amount: 3_000 })],
      profile({ labels: { 통계청구내매점: '카페' }, rules: [byCategory] }),
    );
    expect(result.excluded).toHaveLength(1);
    expect(result.excluded[0].transaction.category).toBe('카페');
  });
});

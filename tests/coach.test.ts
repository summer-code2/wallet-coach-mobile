import { describe, expect, it } from 'vitest';
import {
  buildInsights,
  categoryDeltas,
  challengeProgress,
  coachLine,
  findSubscriptions,
  foodReport,
  monthView,
  paceReport,
  recommendChallenges,
  suggestBudget,
  weekStartOf,
} from '../src/domain/coach';
import type { Transaction } from '../src/domain/transactions';

let row = 0;
const t = (date: string, merchant: string, category: string, amount: number): Transaction => ({
  date,
  merchant,
  category,
  amount,
  sourceRow: (row += 1),
  sourceFile: 'test.csv',
  kind: amount < 0 ? 'refund' : 'spend',
});

/** 15 days of November: 40,000원 a day, exactly. */
const even = Array.from({ length: 15 }, (_, i) => t(`2026-11-${String(i + 1).padStart(2, '0')}`, '마트', '장보기', 40_000));

describe('the month being coached', () => {
  it('is the latest month in the data, as of its last day — not the clock', () => {
    expect(monthView(even)).toEqual({ month: '2026-11', asOf: '2026-11-15', daysInMonth: 30, elapsed: 15, remaining: 15 });
    expect(monthView([])).toBeNull();
  });
});

describe('budget pace', () => {
  it('is steady when spending matches the calendar', () => {
    const r = paceReport(even, 1_200_000)!;
    expect(r.spent).toBe(600_000);
    expect(r.recommended).toBe(600_000);
    expect(r.status).toBe('steady');
    expect(r.projected).toBe(1_200_000);
    expect(r.dailyAllowance).toBe(40_000);
    expect(r.series.mine).toHaveLength(15);
    expect(r.series.recommended[14]).toBe(600_000);
    expect(r.series.lastMonth).toBeNull();
  });

  it('calls it fast, slow and over at the right places', () => {
    expect(paceReport(even, 1_000_000)!.status).toBe('fast');
    expect(paceReport(even, 1_000_000)!.projectedGap).toBe(200_000);
    expect(paceReport(even, 1_500_000)!.status).toBe('slow');
    expect(paceReport(even, 500_000)!.status).toBe('over');
    expect(paceReport(even, 500_000)!.dailyAllowance).toBe(0);
  });

  it('nets refunds, and refuses a budget of nothing', () => {
    const r = paceReport([...even, t('2026-11-15', '마트', '장보기', -40_000)], 1_200_000)!;
    expect(r.spent).toBe(560_000);
    expect(paceReport(even, 0)).toBeNull();
  });

  it('draws last month over the same days when there is one', () => {
    const both = [t('2026-10-03', '마트', '장보기', 100_000), t('2026-10-28', '마트', '장보기', 900_000), ...even];
    const r = paceReport(both, 1_200_000)!;
    expect(r.series.lastMonth).toHaveLength(15);
    expect(r.series.lastMonth![14]).toBe(100_000);
  });

  it('suggests last month less 10%, or this month projected when there is no last month', () => {
    expect(suggestBudget(even)).toBe(1_080_000);
    expect(suggestBudget([t('2026-10-10', '마트', '장보기', 1_000_000), ...even])).toBe(900_000);
    expect(suggestBudget([])).toBeNull();
  });
});

describe('전월 대비', () => {
  it('compares against last month through the same day only', () => {
    const rows = [
      t('2026-10-05', '스타벅스', '카페', 20_000),
      t('2026-10-25', '스타벅스', '카페', 99_000),
      t('2026-11-05', '스타벅스', '카페', 50_000),
      t('2026-11-10', '배민', '배달', 30_000),
    ];
    const [cafe, delivery] = categoryDeltas(rows);
    expect(cafe).toMatchObject({ category: '카페', now: 50_000, before: 20_000, delta: 30_000 });
    expect(delivery).toMatchObject({ category: '배달', before: 0, delta: 30_000 });
  });

  it('has no delta at all without a last month', () => {
    expect(categoryDeltas(even)[0].delta).toBeNull();
  });
});

describe('구독 점검', () => {
  const rows = [
    t('2026-10-05', '넷플릭스', '구독', 13_500),
    t('2026-11-05', '넷플릭스', '구독', 17_000),
    t('2026-11-07', '티빙', '구독', 9_500),
    t('2026-10-12', '헬스장', '문화', 55_000),
    t('2026-11-12', '헬스장', '문화', 55_000),
    t('2026-11-02', '스타벅스', '카페', 4_900),
    t('2026-10-02', '스타벅스', '카페', 4_900),
    t('2026-10-09', '스타벅스', '카페', 4_900),
  ];
  const subs = findSubscriptions(rows);

  it('finds tagged subscriptions and untagged monthly charges, but not a café habit', () => {
    expect(subs.map((s) => s.merchant)).toEqual(['헬스장', '넷플릭스', '티빙']);
  });

  it('flags a price rise with what it was, and overlapping services', () => {
    const netflix = subs.find((s) => s.merchant === '넷플릭스')!;
    expect(netflix.flags).toEqual(['raised', 'overlap']);
    expect(netflix.raisedFrom).toBe(13_500);
    expect(netflix.annual).toBe(204_000);
    expect(subs.find((s) => s.merchant === '헬스장')!.flags).toEqual([]);
  });
});

/** Four weeks: 배달 4 times a week at 24,000원, one 장보기 a week. */
const habit: Transaction[] = [];
for (let week = 0; week < 4; week += 1) {
  for (const dow of [0, 2, 4, 6]) habit.push(t(`2026-11-${String(2 + week * 7 + dow).padStart(2, '0')}`, '배달의민족', '배달', 24_000));
  habit.push(t(`2026-11-${String(3 + week * 7).padStart(2, '0')}`, '이마트', '장보기', 30_000));
}

describe('절약 챌린지', () => {
  const challenges = recommendChallenges(habit);
  const cap = challenges.find((c) => c.id === 'cap-배달')!;

  it('caps a frequent habit at a fraction of the person’s own count', () => {
    expect(cap).toMatchObject({ kind: 'cap', baseline: 4, target: 2, title: '배달 주 2번까지' });
  });

  it('prices the saving through calculateSavings, net of what cooking costs', () => {
    /* (24,000 − 6,000) × 2 a week × 52 ÷ 12 */
    expect(cap.monthlySaving).toBe(156_000);
  });

  it('does not offer a cap for something rare', () => {
    expect(challenges.some((c) => c.id === 'cap-카페')).toBe(false);
  });

  it('offers 집밥 when most food money goes on 배달, and 무지출 when it applies', () => {
    expect(challenges.some((c) => c.id === 'cook')).toBe(true);
    const daily = Array.from({ length: 28 }, (_, i) => t(`2026-11-${String(i + 1).padStart(2, '0')}`, 'CU', '편의점', 3_000));
    expect(recommendChallenges(daily).find((c) => c.id === 'no-spend')).toMatchObject({ baseline: 0, target: 1 });
  });

  it('judges the week the data ends in', () => {
    expect(weekStartOf('2026-11-29')).toBe('2026-11-23');
    const p = challengeProgress(cap, habit)!;
    expect(p).toMatchObject({ weekStart: '2026-11-23', daysCovered: 7, count: 4, state: 'broken' });
    expect(p.marks).toEqual([true, false, true, false, true, false, true]);
  });

  it('is on track mid-week, and leaves unreached days blank', () => {
    const partial = habit.filter((x) => x.date <= '2026-11-25');
    const p = challengeProgress(cap, partial)!;
    expect(p).toMatchObject({ daysCovered: 3, count: 2, state: 'onTrack' });
    expect(p.marks.slice(3)).toEqual([null, null, null, null]);
  });

  it('counts 집밥 from the cook log, not from the statement', () => {
    const cook = challenges.find((c) => c.id === 'cook')!;
    expect(challengeProgress(cook, habit, ['2026-11-24', '2026-11-26'])!).toMatchObject({ count: 2, state: 'onTrack' });
    expect(challengeProgress(cook, habit, ['2026-11-24', '2026-11-26', '2026-11-27'])!.state).toBe('done');
    expect(challengeProgress(cook, habit, ['2026-11-10'])!.count).toBe(0);
  });
});

describe('식비와 인사이트', () => {
  it('splits food money into bought-in and cooked', () => {
    const food = foodReport(habit)!;
    expect(food).toMatchObject({ delivery: 384_000, groceries: 120_000, deliveryCount: 16, deliveryUnit: 24_000 });
    expect(Math.round(food.outsideShare * 100)).toBe(76);
    expect(foodReport(even.map((x) => ({ ...x, category: '교통' })))).toBeNull();
  });

  it('every insight carries a figure, and the food one leads to recipes', () => {
    const insights = buildInsights([...habit, t('2026-11-05', '넷플릭스', '구독', 17_000)]);
    expect(insights.find((i) => i.id === 'food')?.link).toBe('recipes');
    expect(insights.find((i) => i.id === 'subs')?.title).toContain('17,000원');
    for (const i of insights) expect(`${i.title}${i.detail}`).toMatch(/\d/);
    expect(buildInsights([])).toEqual([]);
  });
});

describe('코치의 한마디', () => {
  it('says the same numbers in both voices', () => {
    const r = paceReport(even, 1_000_000)!;
    const strict = coachLine(r, 'strict');
    const warm = coachLine(r, 'warm');
    expect(strict.headline).not.toBe(warm.headline);
    for (const line of [strict, warm]) {
      expect(line.detail).toContain('200,000원');
      expect(line.detail).toContain('26,600원');
    }
  });

  it('has a line for every status', () => {
    for (const budget of [500_000, 1_000_000, 1_200_000, 1_500_000]) {
      const line = coachLine(paceReport(even, budget)!, 'warm');
      expect(line.headline.length).toBeGreaterThan(3);
    }
  });
});

describe('a finished month', () => {
  const full = Array.from({ length: 30 }, (_, i) => t(`2026-11-${String(i + 1).padStart(2, '0')}`, '마트', '장보기', 40_000));

  it('gets a result and a next step instead of advice for zero remaining days', () => {
    const r = paceReport(full, 1_000_000)!;
    expect(r).toMatchObject({ closed: true, status: 'over', dailyBudget: 33_300 });
    for (const style of ['strict', 'warm'] as const) {
      const line = coachLine(r, style);
      expect(`${line.headline}${line.detail}`).not.toContain('0일');
      expect(line.headline).toContain('200,000원');
      expect(line.detail).toContain('33,300원');
    }
    expect(coachLine(paceReport(full, 1_500_000)!, 'strict').headline).toBe('예산 안에서 마감했어요');
  });
});

describe('집밥 is judged in the real week', () => {
  it('counts a meal cooked today even when the statement ended weeks ago, and with no statement at all', () => {
    const cook = recommendChallenges(habit).find((c) => c.id === 'cook')!;
    const p = challengeProgress(cook, habit, ['2026-12-15', '2026-12-16'], '2026-12-16')!;
    expect(p).toMatchObject({ weekStart: '2026-12-14', daysCovered: 3, count: 2 });
    expect(challengeProgress(cook, [], ['2026-12-16'], '2026-12-16')!.count).toBe(1);
    expect(challengeProgress(cook, [], [])).toBeNull();
  });
});

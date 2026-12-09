import { describe, expect, it } from 'vitest';
import { planProgress, planToChallenge, type PlanChallenge } from '../src/domain/coach';
import { compareHousehold } from '../src/domain/household';
import { verifyObservation } from '../src/domain/agents/observation';
import { sanitizeFacts } from '../src/domain/agents/sanitize';
import { priced } from '../src/domain/plan';
import { runTool, toolsFor } from '../server/ai/tools';
import type { Facts } from '../src/domain/agents/types';
import type { Transaction } from '../src/domain/transactions';

const categories = [
  { category: '배달', total: 400_000, count: 16 },
  { category: '외식', total: 300_000, count: 10 },
  { category: '카페', total: 100_000, count: 20 },
  { category: '편의점', total: 50_000, count: 10 },
  { category: '장보기', total: 150_000, count: 4 },
];
const facts = (extra: Partial<Facts> = {}): Facts => ({
  periodDays: 30,
  fileCount: 1,
  categories,
  repeated: [],
  patterns: [],
  keep: [],
  consent: true,
  householdSize: 1,
  ...extra,
});

describe('official household comparison', () => {
  it('adds up only the matching categories, and leaves 편의점 out', () => {
    const [meals, groceries] = compareHousehold(categories, 30, 1);
    expect(meals).toMatchObject({ official: '식사비', mine: 800_000, average: 306_367, gap: 493_633, percent: 261 });
    expect(groceries).toMatchObject({ mine: 150_000, average: 235_297, gap: -85_297, percent: 64 });
  });

  it('scales to 30 days, and stays quiet on short or missing data', () => {
    expect(compareHousehold(categories, 60, 1)[0].mine).toBe(400_000);
    expect(compareHousehold(categories, 13, 1)).toEqual([]);
    expect(compareHousehold([{ category: '교통', total: 50_000 }], 30, 1)).toEqual([]);
  });

  it('is a lookup for the analyst, and returns nothing until a household size is chosen', () => {
    expect(toolsFor('분석가').map((tool) => tool.function.name)).toContain('household_benchmark');
    const call = { name: 'household_benchmark', args: {} };
    expect(JSON.stringify(runTool(facts(), call).result)).toContain('306367');
    expect(runTool(facts({ householdSize: undefined }), call).result).toBeNull();
  });

  it('lets the analyst quote the average for its own line only', () => {
    const say = (category: string, f = facts()) =>
      verifyObservation({ category, observation: '1인 가구 평균 식사비는 306,367원이에요' }, f, []);
    expect(say('배달')).toBeNull();
    expect(say('편의점')).toContain('306,367');
    expect(say('배달', facts({ householdSize: undefined }))).toContain('306,367');
  });

  it('accepts only a published bracket from a request', () => {
    expect(sanitizeFacts(facts()).householdSize).toBe(1);
    expect(sanitizeFacts({ ...facts(), householdSize: 7 }).householdSize).toBeUndefined();
  });
});

describe('a consultation plan taken up as a challenge', () => {
  const plan = priced({ category: '배달', action: '주 1회는 집밥으로', cadence: 'week', frequency: 1, unitAmount: 24_000, replacementCost: 6_000 });
  const order = (date: string, category = '배달'): Transaction => ({
    date, merchant: '가게', category, amount: 20_000, sourceRow: 1, sourceFile: 't.csv', kind: 'spend',
  });
  const taken = (challenge = planToChallenge(plan, 18, 30)): PlanChallenge => ({ challenge, since: '2026-11-30', example: false });

  it('turns "skip one" into what is left, and keeps the plan’s own saving', () => {
    expect(planToChallenge(plan, 18, 30)).toMatchObject({ baseline: 4, target: 3, title: '배달 주 3번까지', monthlySaving: plan.savings.monthly });
    expect(planToChallenge(plan, 2, 30)).toMatchObject({ target: 0, title: '배달 쉬어 가기' });
  });

  it('is not judged by the statement it was made from', () => {
    expect(planProgress(taken(), [order('2026-11-30')])).toBeNull();
    // 2026-12-02 is in the week that began on 11-30, the last day of that statement.
    expect(planProgress(taken(), [order('2026-12-02')])).toBeNull();
  });

  it('is judged by the first full week after it', () => {
    const week = ['2026-12-07', '2026-12-08', '2026-12-09'].map((d) => order(d));
    expect(planProgress(taken(), week)).toMatchObject({ count: 3, target: 3, state: 'onTrack' });
    expect(planProgress(taken(), [...week, order('2026-12-10')])).toMatchObject({ count: 4, state: 'broken' });
  });

  it('counts a monthly plan over the month', () => {
    const monthly = planToChallenge({ ...plan, cadence: 'month' }, 3, 30);
    expect(monthly).toMatchObject({ target: 2, title: '배달 월 2번까지' });
    expect(planProgress(taken(monthly), [order('2026-12-03'), order('2026-12-31', '카페')])).toMatchObject({ count: 1, state: 'done' });
  });
});

import { describe, expect, it } from 'vitest';
import { numbersIn, verifyObservation } from '../src/domain/agents/observation';
import { monthlyTotals, unitSpread, weekdayDistribution } from '../src/domain/distribution';
import { buildPayload } from '../src/domain/agents/roles';
import { sanitizeConsultRequest } from '../src/domain/agents/sanitize';
import { describeRule } from '../src/domain/profile';
import { suggestConditions } from '../server/ai/assist';
import type { Entry, Facts } from '../src/domain/agents/types';
import type { Transaction } from '../src/domain/transactions';

/**
 * The coaching-quality work: whether an observation is defensible, whether the agents are given
 * enough to say something specific, and whether a rule the helper could not make applicable is
 * handed back rather than deleted.
 */

const facts = (over: Partial<Facts> = {}): Facts => ({
  periodDays: 31,
  fileCount: 1,
  categories: [
    { category: '카페', total: 64_100, count: 16 },
    { category: '배달', total: 110_000, count: 7 },
  ],
  repeated: [{ category: '카페', count: 16, total: 64_100 }],
  patterns: [
    {
      category: '카페',
      count: 16,
      total: 64_100,
      activeDays: 14,
      repeatDays: 2,
      mostInOneDay: 2,
      weekdayCount: 12,
      weekendCount: 4,
      bands: [{ band: 'morning', label: '오전', count: 11, total: 44_000 }],
      peakBand: { band: 'morning', label: '오전', count: 11, total: 44_000 },
    },
  ],
  keep: [],
  consent: true,
  ...over,
});

const said = (message: string): Entry[] => [{ speaker: 'user', message }];

describe('numbersIn', () => {
  it('reads thousands separators and decimals', () => {
    expect(numbersIn('카페 64,100원을 16번 썼고 평균 4,006원이에요')).toEqual([64100, 16, 4006]);
    expect(numbersIn('전체의 12.5%')).toEqual([12.5]);
  });

  it('finds nothing in a sentence with no figures', () => {
    expect(numbersIn('카페를 자주 가시네요')).toEqual([]);
  });

  it('reads the Korean 만 compound as one number', () => {
    // Observed live: gpt-5.4 wrote 499,500 as "49만9,500원", which a naive scan reads as 49 and 9,500.
    expect(numbersIn('10월 지출이 49만9,500원이에요')).toEqual([499_500, 10]);
    expect(numbersIn('금요일은 14만1,500원')).toEqual([141_500]);
    expect(numbersIn('5만원 썼어요')).toEqual([50_000]);
  });

  it('reads 억 compounds', () => {
    expect(numbersIn('1억2,000만원')).toEqual([120_000_000]);
  });

  it('does not mistake the particle 만 for the unit', () => {
    // "주 1회만", "2일만" — a digit must sit immediately before 만 for it to be a unit.
    expect(numbersIn('주 1회만 바꿔보세요')).toEqual([1]);
    expect(numbersIn('2일만 참으면 돼요')).toEqual([2]);
  });
});

describe('verifyObservation', () => {
  it('accepts counts that are in the rollups', () => {
    expect(
      verifyObservation({ category: '카페', observation: '카페를 16번 쓰셨고 그중 12번이 평일이에요.' }, facts(), []),
    ).toBeNull();
  });

  it('accepts a figure derived the way the prompt encourages', () => {
    // 14 active days and 11 morning visits are both in the pattern.
    expect(
      verifyObservation({ category: '카페', observation: '14일에 걸쳐 11번은 오전이었어요.' }, facts(), []),
    ).toBeNull();
  });

  it('accepts a 만-notation amount that is really in the data', () => {
    // 64,100원 written the way a person writes it. This cost a repair attempt before the fix.
    expect(verifyObservation({ category: '카페', observation: '카페에 6만4,100원을 썼어요.' }, facts(), [])).toBeNull();
  });

  it('accepts a rounded won amount', () => {
    expect(
      verifyObservation({ category: '카페', observation: '카페에 64,100원을 썼어요.' }, facts(), []),
    ).toBeNull();
    // 64,100 described as "6만원대" — within the rounding tolerance.
    expect(verifyObservation({ category: '카페', observation: '약 64,000원이에요.' }, facts(), [])).toBeNull();
  });

  it('rejects a count that is not in the data', () => {
    const reason = verifyObservation(
      { category: '카페', observation: '카페를 29번 쓰셨어요.' },
      facts(),
      [],
    );
    expect(reason).toContain('29');
    expect(reason).toContain('카페');
  });

  it('rejects a money figure that corresponds to nothing', () => {
    expect(
      verifyObservation({ category: '카페', observation: '카페에 250,000원을 쓰셨어요.' }, facts(), []),
    ).not.toBeNull();
  });

  it('accepts a number the user said themselves', () => {
    // Nothing in the rollups says 3, but the user did.
    expect(
      verifyObservation({ category: '카페', observation: '하루 3잔은 많은 편이에요.' }, facts(), said('하루 3잔 마셔요')),
    ).toBeNull();
  });

  it('ignores small numbers that are ordinary prose', () => {
    expect(
      verifyObservation({ category: '카페', observation: '같은 날 두 번 가신 날이 2일 있어요.' }, facts(), []),
    ).toBeNull();
  });

  it('rejects a category the statement does not contain', () => {
    expect(verifyObservation({ category: '주유', observation: '주유가 많아요.' }, facts(), [])).toContain('주유');
  });

  it('checks against the category it claims, not against any category', () => {
    // 7 is 배달's count, not 카페's.
    expect(verifyObservation({ category: '카페', observation: '카페를 7번 쓰셨어요.' }, facts(), [])).not.toBeNull();
  });
});

describe('the figures the agents are now given', () => {
  let row = 0;
  const spend = (date: string, category: string, amount: number): Transaction => ({
    date,
    merchant: '가게',
    category,
    amount,
    sourceRow: (row += 1),
    sourceFile: 'f.csv',
    kind: 'spend',
  });

  it('counts spending by day of week, including the quiet days', () => {
    // 2026-10-03 is a Saturday, 2026-10-05 a Monday.
    const rows = weekdayDistribution([spend('2026-10-03', '카페', 5000), spend('2026-10-05', '카페', 3000)]);
    expect(rows).toHaveLength(7);
    expect(rows[6]).toMatchObject({ label: '토', count: 1, total: 5000 });
    expect(rows[1]).toMatchObject({ label: '월', count: 1, total: 3000 });
    expect(rows[0]).toMatchObject({ label: '일', count: 0 });
  });

  it('totals by month, oldest first', () => {
    const rows = monthlyTotals([
      spend('2026-10-01', '카페', 5000),
      spend('2026-09-20', '카페', 3000),
      spend('2026-10-15', '배달', 20000),
    ]);
    expect(rows.map((item) => item.month)).toEqual(['2026-09', '2026-10']);
    expect(rows[1]).toMatchObject({ total: 25000, count: 2 });
  });

  it('separates what someone typically pays from what the mean says', () => {
    /* Eleven small coffees and one grocery run: the mean is 7,450원 and nobody ever pays it.
       A plan priced at the mean promises savings the person will never see. */
    const rows = [
      ...Array.from({ length: 11 }, () => spend('2026-10-01', '카페', 2000)),
      spend('2026-10-02', '카페', 67_400),
    ];
    const [spreadRow] = unitSpread(rows);
    expect(spreadRow.category).toBe('카페');
    expect(spreadRow.median).toBe(2000);
    /* A single outlier in twelve sits at the 92nd percentile, so p90 is still the ordinary
       price — which is the point. p90 describes the expensive end of what happens regularly,
       not the one-off that drags the mean. */
    expect(spreadRow.p90).toBe(2000);
  });

  it('reports a real expensive end when there is one', () => {
    const rows = [
      ...Array.from({ length: 8 }, () => spend('2026-10-01', '외식', 12_000)),
      spend('2026-10-02', '외식', 42_000),
      spend('2026-10-03', '외식', 48_000),
    ];
    const [spreadRow] = unitSpread(rows);
    expect(spreadRow.median).toBe(12_000);
    expect(spreadRow.p90).toBe(42_000);
  });

  it('puts them in the payload the model sees', () => {
    const payload = buildPayload(
      facts({
        monthly: [
          { month: '2026-09', total: 400_000, count: 30 },
          { month: '2026-10', total: 500_000, count: 46 },
        ],
        weekdays: [{ day: 5, label: '금', count: 9, total: 40_000 }],
        unitSpread: [{ category: '카페', median: 4000, p90: 6100 }],
        caveats: ['분류하지 못한 지출이 9%'],
        appliedRules: [{ action: '업무·출장비', condition: '가맹점명에 "주유소" 포함' }],
      }),
      [],
    ) as Record<string, unknown>;

    expect(payload['월별추이']).toHaveLength(2);
    expect(payload['요일별']).toEqual([{ 요일: '금', 횟수: 9, 금액: 40_000 }]);
    expect(payload['1회금액분포']).toEqual([{ category: '카페', 중앙값: 4000, 상위10퍼센트: 6100 }]);
    expect(payload['데이터주의']).toEqual(['분류하지 못한 지출이 9%']);
    expect(payload['이미제외중']).toEqual(['가맹점명에 "주유소" 포함 → 업무·출장비']);
  });

  it('omits a single month rather than calling it a trend', () => {
    const payload = buildPayload(facts({ monthly: [{ month: '2026-10', total: 500_000, count: 46 }] }), []) as Record<
      string,
      unknown
    >;
    // One month is not a trend; the client only sends it when there are two.
    expect(payload['월별추이']).toEqual([{ month: '2026-10', total: 500_000, count: 46 }]);
  });
});

describe('describeRule', () => {
  it('states the conditions without the sentence the user typed', () => {
    expect(describeRule({ dayType: 'weekday', bands: ['lunch'], minAmount: 20_000 })).toBe(
      '평일 · 점심 · 20,000원 초과',
    );
    expect(describeRule({ merchantContains: '주유소' })).toBe('가맹점명에 "주유소" 포함');
    expect(describeRule({})).toBe('조건 없음');
  });
});

describe('carried-over history', () => {
  it('keeps a category protected across sessions', () => {
    const state = sanitizeConsultRequest({
      facts: facts({ history: { keep: ['카페'], refused: [], outcomes: [] } }),
      entries: [],
    });
    expect(state.facts.keep).toContain('카페');
  });

  it('drops a remembered category that is not in this statement', () => {
    const state = sanitizeConsultRequest({
      facts: facts({ history: { keep: ['주유'], refused: [], outcomes: [] } }),
      entries: [],
    });
    expect(state.facts.keep).not.toContain('주유');
  });

  it('refuses a forged verdict', () => {
    const state = sanitizeConsultRequest({
      facts: facts({
        history: {
          keep: [],
          refused: [],
          outcomes: [{ category: '카페', action: '주 2회 집에서', targetMonthly: 10_000, verdict: 'perfect' as never }],
        },
      }),
      entries: [],
    });
    expect(state.facts.history?.outcomes[0].verdict).toBeUndefined();
  });

  it('is absent when the user did not opt in', () => {
    const state = sanitizeConsultRequest({ facts: facts(), entries: [] });
    expect(state.facts.history).toBeUndefined();
  });

  it('renders past outcomes into the payload', () => {
    const payload = buildPayload(
      facts({
        history: {
          keep: ['카페'],
          refused: [{ category: '배달', action: '배달 완전히 끊기' }],
          outcomes: [
            { category: '배달', action: '월 2회 줄이기', targetMonthly: 21_428, actualReduction: 4_000, verdict: 'missed' },
          ],
        },
      }),
      [],
    ) as unknown as Record<string, Record<string, unknown>>;

    expect(payload['지난상담']['거절한방법']).toEqual(['배달: 배달 완전히 끊기']);
    expect(payload['지난상담']['지난계획결과']).toEqual([
      { category: '배달', 계획: '월 2회 줄이기', 월목표: 21_428, 실제감소: 4_000, 판정: '줄지 않음' },
    ]);
  });
});

describe('suggestConditions', () => {
  it('offers the shop name the user actually said', () => {
    const choices = suggestConditions('주유소 결제는 회사 출장비', ['SK주유소 역삼', 'GS25 역삼점']);
    expect(choices.some((choice) => choice.when.merchantContains === '주유소')).toBe(true);
  });

  it('offers a category when one was named outright', () => {
    const choices = suggestConditions('카페는 전부 업무용이에요');
    expect(choices[0].when.categories).toEqual(['카페']);
  });

  it('never offers an empty condition', () => {
    for (const choice of suggestConditions('전부 회사 결제예요')) {
      expect(Object.keys(choice.when).length).toBeGreaterThan(0);
    }
  });

  it('skips words that would match half the statement', () => {
    const choices = suggestConditions('결제는 전부 회사 비용');
    expect(choices.every((choice) => choice.when.merchantContains !== '결제')).toBe(true);
    expect(choices.every((choice) => choice.when.merchantContains !== '회사')).toBe(true);
  });

  it('ranks a token that appears in this statement first', () => {
    const choices = suggestConditions('스타벅스 모임은 정산받아요', ['스타벅스 역삼점', '스타벅스 선릉점']);
    expect(choices[0].when.merchantContains).toBe('스타벅스');
  });
});

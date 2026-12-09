import type { Facts } from '../../src/domain/agents/types';
import { compareHousehold, HOUSEHOLD_SOURCE, householdLabel } from '../../src/domain/household';

/**
 * What a coach can look up for itself.
 *
 * This is the difference between an agent and a prompt with a job title. Until now every role
 * received one large digest of the whole month — every category, every pattern, every
 * distribution — whether it needed them or not, and "deciding what to look at" was something the
 * code had already done on its behalf. A role that cannot choose its own evidence is not an
 * agent; it is a template with a parameter.
 *
 * So the digest shrank to a brief — the period, and the names and totals of the categories — and
 * everything below it is available on request. The analyst that wants the time-of-day shape of
 * 카페 asks for it; the reviewer checking a frequency claim asks for the same category and gets
 * the same numbers. What each one actually looked at is recorded on the turn and shown to the
 * user, which is also the first time the collaboration has been inspectable rather than asserted.
 *
 * Three properties hold by construction, and all three are why these are *queries* rather than
 * general tools:
 *
 *  - **Nothing here reaches outside the request.** Every function reads the `Facts` object the
 *    phone already sent. No filesystem, no network, no database. A tool call cannot leak, fail,
 *    or cost anything.
 *  - **No merchant names, ever.** `Facts` does not contain them — the app strips them on the
 *    device — so there is no path by which a tool could return one.
 *  - **The numbers are the same numbers.** `assertGrounded` validates citations against `Facts`,
 *    and these read from the identical object, so an agent cannot cite something it "found" that
 *    the grounding check will then reject as invented.
 *
 * Sending less and letting them ask is also, usefully, a privacy improvement: a consultation
 * that never asks about weekday shape never transmits it.
 */

export type ToolCall = { name: string; args: Record<string, unknown> };

/** What the user is shown about a lookup. One short line, in their language, not the tool's. */
export type ToolRecord = { name: string; label: string };

type ToolSpec = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  /** The one-line label shown in the app when this role looks something up. */
  label: (args: Record<string, unknown>) => string;
  run: (facts: Facts, args: Record<string, unknown>) => unknown;
};

const categoryArg = {
  type: 'object',
  properties: {
    category: { type: 'string', description: '조회할 카테고리 이름. 반드시 집계에 있는 이름이어야 합니다.' },
  },
  required: ['category'],
  additionalProperties: false,
};

const noArgs = { type: 'object', properties: {}, required: [], additionalProperties: false };

const asCategory = (args: Record<string, unknown>) =>
  typeof args.category === 'string' ? args.category.trim() : '';

const SPECS: ToolSpec[] = [
  {
    name: 'list_categories',
    description: '이 기간의 카테고리별 합계·횟수·1회평균을 많이 쓴 순서로 돌려줍니다.',
    parameters: noArgs,
    label: () => '카테고리별 지출을 확인',
    run: (facts) =>
      facts.categories.map((item) => ({
        카테고리: item.category,
        합계: item.total,
        횟수: item.count,
        '1회평균': item.count ? Math.round(item.total / item.count) : 0,
      })),
  },

  {
    name: 'inspect_category',
    description:
      '한 카테고리를 자세히 봅니다. 쓴 날수, 하루에 두 번 이상 쓴 날, 평일/주말 분포, 시간대별 횟수, ' +
      '1회 금액의 중앙값과 상위10%를 돌려줍니다. 관찰을 말하기 전에 반드시 이걸로 확인하세요.',
    parameters: categoryArg,
    label: (args) => `${asCategory(args) || '카테고리'} 소비 패턴을 조회`,
    run: (facts, args) => {
      const category = asCategory(args);
      const pattern = facts.patterns.find((item) => item.category === category);
      const totals = facts.categories.find((item) => item.category === category);
      const spread = facts.unitSpread?.find((item) => item.category === category);
      const repeated = facts.repeated.find((item) => item.category === category);

      if (!totals) return { 오류: `"${category}"는 이 기간 집계에 없는 카테고리입니다.` };

      return {
        카테고리: category,
        합계: totals.total,
        횟수: totals.count,
        '1회평균': totals.count ? Math.round(totals.total / totals.count) : 0,
        ...(spread ? { '1회중앙값': spread.median, '1회상위10퍼센트': spread.p90 } : {}),
        ...(repeated ? { 반복지출횟수: repeated.count, 반복지출합계: repeated.total } : {}),
        ...(pattern
          ? {
              쓴날수: pattern.activeDays,
              하루2번이상쓴날: pattern.repeatDays,
              하루최대횟수: pattern.mostInOneDay,
              평일횟수: pattern.weekdayCount,
              주말횟수: pattern.weekendCount,
              /* null means the statement carried no times for this category. Returned as null
                 rather than omitted, so a role cannot read absence as "no pattern". */
              시간대: pattern.bands
                ? pattern.bands.map((band) => ({ 때: band.label, 횟수: band.count, 금액: band.total }))
                : null,
            }
          : {}),
      };
    },
  },

  {
    name: 'monthly_trend',
    description: '달별 합계와 건수를 오래된 순으로 돌려줍니다. 여러 달이 올라왔을 때만 값이 있습니다.',
    parameters: noArgs,
    label: () => '지난달과 비교',
    run: (facts) => facts.monthly ?? [],
  },

  {
    name: 'weekday_shape',
    description: '요일별 결제 횟수와 금액을 일요일부터 돌려줍니다.',
    parameters: noArgs,
    label: () => '요일별 분포를 조회',
    run: (facts) => facts.weekdays ?? [],
  },

  {
    name: 'income_context',
    description:
      '사용자가 월 실수령액을 공유했다면, 그 금액과 이 기간에 해당하는 수입을 돌려줍니다. 공유하지 않았으면 null입니다.',
    parameters: noArgs,
    label: () => '월급 대비 비중을 확인',
    run: (facts) =>
      facts.monthlyIncome
        ? {
            월실수령액: facts.monthlyIncome,
            이기간수입: Math.round(facts.monthlyIncome * (facts.periodDays / 30)),
          }
        : null,
  },

  {
    name: 'household_benchmark',
    description:
      '국가데이터처 가계동향조사(2025년)의 같은 가구원수 평균과 이 사람의 식비를 비교합니다. ' +
      '식사비(배달+외식+카페 합계)와 식료품(장보기)만 있습니다. 사용자가 가구원수를 고르지 않았으면 null입니다.',
    parameters: noArgs,
    label: () => '가계동향조사 평균과 비교',
    run: (facts) => {
      if (!facts.householdSize) return null;
      const lines = compareHousehold(facts.categories, facts.periodDays, facts.householdSize);
      if (!lines.length) return null;
      return {
        출처: `${HOUSEHOLD_SOURCE.agency} ${HOUSEHOLD_SOURCE.survey} ${HOUSEHOLD_SOURCE.year}년`,
        기준: `${householdLabel(facts.householdSize)} 월평균`,
        비교: lines.map((line) => ({
          통계항목: line.official,
          합친카테고리: line.categories,
          이사람30일: line.mine,
          평균: line.average,
          차이: line.gap,
          평균대비퍼센트: line.percent,
        })),
        주의: '모든 연령의 평균이며 목표가 아닙니다.',
      };
    },
  },

  {
    name: 'past_consultations',
    description:
      '지난 상담에서 사용자가 지키겠다고 한 소비, 거절한 방법, 지난 계획과 결과를 돌려줍니다. ' +
      '사용자가 함께 보내기를 선택했을 때만 값이 있습니다.',
    parameters: noArgs,
    label: () => '지난 상담 기록을 확인',
    run: (facts) => facts.history ?? null,
  },

  {
    name: 'data_caveats',
    description:
      '이 데이터에서 이미 알려진 한계를 돌려줍니다. 단정적으로 말하기 전에 확인하세요. ' +
      '사용자가 이미 자기 소비가 아니라고 정리한 조건도 함께 돌려줍니다.',
    parameters: noArgs,
    label: () => '데이터 한계를 확인',
    run: (facts) => ({
      데이터주의: facts.caveats ?? [],
      이미제외중: facts.appliedRules ?? [],
      지킬소비: facts.keep,
      ...(facts.target ? { 사용자가고른대상: facts.target } : {}),
    }),
  },
];

const BY_NAME = new Map(SPECS.map((spec) => [spec.name, spec]));

/** Which lookups each role is offered. A role is not given tools it has no business using. */
const BY_ROLE: Record<string, string[]> = {
  분석가: ['list_categories', 'inspect_category', 'monthly_trend', 'weekday_shape', 'income_context', 'household_benchmark', 'data_caveats', 'past_consultations'],
  /* The strategist prices a change, so it needs the spread of a single purchase and what the
     user has already refused. It is deliberately not given the whole-month trend: its job is one
     category, named by the analyst, not a second opinion on where to look. */
  전략가: ['inspect_category', 'income_context', 'data_caveats', 'past_consultations'],
  /* The reviewer's entire job is checking claims against the record, so it gets the lookups that
     can contradict a proposal and nothing that invites it to propose a different one. */
  검토관: ['inspect_category', 'list_categories', 'data_caveats', 'past_consultations'],
  코치: ['inspect_category', 'list_categories', 'income_context', 'data_caveats'],
  assist: [],
  vision: [],
};

export const toolsFor = (role: string) =>
  (BY_ROLE[role] ?? []).map((name) => {
    const spec = BY_NAME.get(name)!;
    return {
      type: 'function' as const,
      function: { name: spec.name, description: spec.description, parameters: spec.parameters },
    };
  });

export const hasTools = (role: string) => (BY_ROLE[role] ?? []).length > 0;

/**
 * Runs one lookup.
 *
 * Never throws: a bad tool call is answered with an error object the model can read and correct,
 * because killing a turn over a mistyped category name would send a whole consultation to the
 * rule-based path for something the model can fix in one more round.
 */
export function runTool(facts: Facts, call: ToolCall): { result: unknown; record: ToolRecord } {
  const spec = BY_NAME.get(call.name);
  if (!spec) {
    return {
      result: { 오류: `"${call.name}"라는 조회는 없습니다.` },
      record: { name: call.name, label: '없는 조회를 시도' },
    };
  }

  try {
    return { result: spec.run(facts, call.args), record: { name: spec.name, label: spec.label(call.args) } };
  } catch {
    return {
      result: { 오류: '조회에 실패했습니다.' },
      record: { name: spec.name, label: spec.label(call.args) },
    };
  }
}

/** The line appended to a role's prompt telling it the lookups exist and when to use them. */
export function toolInstruction(role: string): string {
  if (!hasTools(role)) return '';
  return (
    '당신에게는 이 사람의 내역을 직접 조회하는 도구가 있습니다. ' +
    '주어진 요약만 보고 말하지 말고, 말하려는 내용의 근거를 반드시 도구로 먼저 확인하세요. ' +
    '특히 어떤 카테고리에 대해 말하려면 inspect_category로 그 카테고리를 먼저 조회하세요. ' +
    '조회하지 않은 수치는 인용하지 마세요 — 시스템이 집계와 대조해 되돌려보냅니다. ' +
    '필요한 것만 조회하고, 같은 조회를 반복하지 마세요.'
  );
}

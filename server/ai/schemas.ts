import type { Job } from './models';

/**
 * The JSON Schemas enforced by Structured Outputs, and the prompt text that describes them.
 *
 * Two rules of OpenAI's strict mode shape everything here: every object must set
 * `additionalProperties: false`, and **every** property must appear in `required`. There is no
 * optional field — an absent value is expressed as a nullable type. That is why the shapes below
 * look more verbose than the prose schemas they replace.
 *
 * Property names are ASCII. The reviewer's fields are Korean in the hand-written prompt and in
 * `verdict.ts`, which reads them; rather than bet on non-ASCII identifiers being accepted by the
 * schema validator — a 400 there would send every reviewer turn to the rule-based path — the
 * schema uses ASCII and `toLegacyShape` renames them back on the way in. One small adapter, no
 * gamble, and `verdict.ts` is untouched.
 *
 * The schema does not replace server-side validation. It makes the *shape* reliable; whether the
 * values are grounded in this user's data is still decided by `parsePlan`/`assertGrounded`/
 * `verdict`, because a model can satisfy a schema perfectly and still invent a number.
 */

type JsonSchema = Record<string, unknown>;

const str = (description: string): JsonSchema => ({ type: 'string', description });
const nullableStr = (description: string): JsonSchema => ({ type: ['string', 'null'], description });
const bool = (description: string): JsonSchema => ({ type: 'boolean', description });

/** A list of short tappable answers, or null when the turn asks nothing. */
const nullableOptions = (description: string): JsonSchema => ({
  type: ['array', 'null'],
  items: { type: 'string' },
  description,
});

/** The five plan fields every proposal carries. Shared by 전략가 and 코치. */
const PLAN_PROPERTIES: Record<string, JsonSchema> = {
  category: str('줄일 카테고리 이름. "고를 수 있는 카테고리" 목록 안에서만.'),
  cadence: { type: 'string', enum: ['week', 'month'], description: '매주 반복이면 week, 월 단위면 month.' },
  action: str('실천 행동 한 문장. cadence와 frequency에 맞는 횟수를 반드시 말할 것.'),
  frequency: {
    type: 'integer',
    minimum: 1,
    description: '그 기간에 이 소비를 몇 번 바꾸거나 건너뛸지. 남기는 횟수가 아님. 해당 상한 이하.',
  },
  unitAmount: { type: 'number', minimum: 0, description: '그 1회에 원래 쓰던 금액. 카테고리 1회평균과 비슷해야 함.' },
  replacementCost: {
    type: 'number',
    minimum: 0,
    description: '대체할 때 드는 금액. unitAmount보다 작아야 하고, 아무것도 안 쓰면 0.',
  },
};

const object = (properties: Record<string, JsonSchema>): JsonSchema => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

export const SCHEMAS: Record<Job, { name: string; schema: JsonSchema }> = {
  /**
   * Reading one slice of a statement screenshot.
   *
   * `kind` is the field that stops a month being counted twice. Card apps print a category
   * subtotal directly above the purchases that make it up, and 현대카드's 소비분류 screen prints
   * the month total above those — three kinds of number in one column, all formatted alike. The
   * model is asked to label each one rather than to filter, because a row it was told to drop is
   * a row nobody can audit; `reconcile` is what decides which are spent.
   *
   * `confidence` is per row and is used downstream: anything under NEEDS_REVIEW is put in front
   * of the user before a single figure is computed from it.
   */
  vision: {
    name: 'statement_slice',
    schema: object({
      rows: {
        type: 'array',
        maxItems: 30,
        description:
          '이미지에서 읽은 줄. 위에서 아래 순서로. 읽을 수 없으면 빈 배열. 추측해서 만들어내지 말 것.',
        items: object({
          kind: {
            type: 'string',
            enum: ['transaction', 'categoryTotal', 'monthTotal'],
            description:
              '개별 결제면 transaction. 카테고리 합계(예: "카페 64,100원")면 categoryTotal. 그 달 전체 합계면 monthTotal.',
          },
          date: nullableStr(
            'YYYY-MM-DD. 줄에 "10.02"처럼 연도가 없으면 화면 위쪽 제목·기간 표기에서 연도를 찾아 붙일 것. ' +
              '화면 어디에도 연도가 없으면 0000-MM-DD로 적을 것. 날짜 자체가 안 보이면 null.',
          ),
          time: nullableStr('HH:MM 24시간. 화면에 시각이 없으면 null.'),
          merchant: nullableStr('가맹점 이름 그대로. 카드번호·계좌번호는 절대 넣지 말 것.'),
          amount: {
            type: ['number', 'null'],
            description: '원 단위 숫자만. 쉼표와 "원" 제거. 취소·환불이면 음수. 못 읽으면 null.',
          },
          issuerCategory: nullableStr('카드사가 붙인 분류명이 보이면 그대로. 없으면 null.'),
          label: nullableStr('합계 줄의 이름. transaction이면 null.'),
          confidence: {
            type: 'number',
            minimum: 0,
            maximum: 1,
            description: '이 줄을 정확히 읽었다는 확신. 흐리거나 잘렸으면 0.5 아래로.',
          },
        }),
      },
    }),
  },
  /**
   * One grocery receipt (or a photo of what was bought).
   *
   * `shelfDays` is the only date-like field and it is a duration, not a date: the model says "keeps
   * about a week", `addDays` turns that into a calendar day. A model asked for a date will
   * produce a plausible one in the wrong year.
   */
  receipt: {
    name: 'grocery_receipt',
    schema: object({
      items: {
        type: 'array',
        maxItems: 40,
        description: '영수증·장본 사진에서 읽은 식재료. 위에서 아래 순서로. 식재료가 아닌 줄(봉투, 할인, 합계, 포인트)은 넣지 말 것.',
        items: object({
          name: str('식재료 이름. 브랜드·용량 표기는 빼고 "우유", "두부"처럼 짧게. 영수증의 약어는 풀어서.'),
          quantity: { type: 'number', minimum: 0, description: '수량. 안 보이면 1.' },
          unit: str('개, 모, 팩, 봉, 단, kg 등 짧은 단위. 모르면 "개".'),
          place: { type: 'string', enum: ['fridge', 'freezer', 'pantry'], description: '보통 보관하는 곳.' },
          category: { type: 'string', enum: ['veg', 'meat', 'dairy', 'sauce', 'etc'], description: '분류.' },
          shelfDays: {
            type: ['integer', 'null'],
            minimum: 1,
            description: '사서 보관했을 때 대략 먹을 수 있는 일수. 확신이 없으면 null.',
          },
          confidence: { type: 'number', minimum: 0, maximum: 1, description: '이 줄을 정확히 읽었다는 확신.' },
        }),
      },
    }),
  },
  /** This week's shopping, built from what is already in the fridge. */
  weekplan: {
    name: 'week_plan',
    schema: object({
      summary: str('이번 주 식단과 장보기를 한두 문장으로.'),
      useSoon: {
        type: 'array',
        maxItems: 5,
        description: '기한이 가까워 먼저 먹어야 하는 재고. 반드시 "현재 냉장고 재고" 목록에 있는 이름 그대로.',
        items: object({
          name: str('재고 목록에 있는 이름 그대로.'),
          idea: str('그 재료를 쓰는 간단한 요리나 먹는 방법 한 문장.'),
        }),
      },
      buy: {
        type: 'array',
        maxItems: 10,
        description: '이번 주에 새로 사면 좋은 재료. 이미 충분히 있는 재료는 넣지 말 것.',
        items: object({
          name: str('재료 이름.'),
          quantity: str('권장 수량, 예: "1모", "2개". 모르면 빈 문자열.'),
          reason: str('왜 필요한지 한 문장. 먼저 먹을 재료와 어울리는지 등.'),
        }),
      },
    }),
  },
  분석가: {
    name: 'analyst_turn',
    schema: object({
      message: str('사용자에게 건네는 말 한두 문장. 관찰한 수치를 반드시 포함.'),
      finding: object({
        category: str('관찰한 카테고리 이름. 카테고리별집계에 있는 것만.'),
        observation: str('그 카테고리에 대해 발견한 사실 한 문장. 반드시 입력에 실제로 있는 수치를 포함.'),
      }),
      question: str('질문 한 문장.'),
      options: {
        type: 'array',
        items: { type: 'string' },
        minItems: 2,
        maxItems: 5,
        description: '그 질문에 그대로 답이 되는 짧은 보기.',
      },
    }),
  },

  전략가: {
    name: 'strategist_turn',
    schema: object({
      ...PLAN_PROPERTIES,
      message: str('사용자에게 보여줄 한 문장 요약. 왜 이 조건인지가 드러나야 함. 금액은 쓰지 말 것.'),
      needsUser: bool('답에 따라 제안이 달라지는 경우에만 true.'),
      question: nullableStr('needsUser가 true일 때 질문 한 문장. 아니면 null.'),
      options: nullableOptions('needsUser가 true일 때 보기 2~4개. 아니면 null.'),
    }),
  },

  검토관: {
    name: 'reviewer_turn',
    schema: object({
      conflictsWithUser: bool('제안이 사용자가 대화에서 실제로 한 말과 모순될 때만 true.'),
      quote: nullableStr('conflictsWithUser가 true면 사용자가 실제로 한 말을 그대로 옮긴 문장. 아니면 null.'),
      missingReplacementCost: bool('더 싼 대체 수단을 전제하는데 replacementCost가 0일 때만 true.'),
      exceedsRollup: bool('횟수나 금액이 집계된 범위를 넘을 때만 true.'),
      sustainabilityConcern: bool('수치는 맞지만 이 사람의 생활 패턴상 계속하기 어려워 보일 때만 true.'),
      concernGround: nullableStr(
        'sustainabilityConcern이 true면 그 이유 한 문장. 사용자가 한 말이나 관찰된 수치를 반드시 근거로 들 것. 아니면 null.',
      ),
      message: str('무엇을 어떻게 확인했는지 한두 문장. 승인/반려 판정 문구는 쓰지 말 것. 판정은 시스템이 함.'),
      reason: nullableStr('고쳐야 할 점이 있으면 어느 값을 어떻게 바꿔야 하는지. 없으면 null.'),
      needsUser: bool('사용자에게 꼭 물어야 할 때만 true.'),
      question: nullableStr('needsUser가 true일 때 질문. 아니면 null.'),
      options: nullableOptions('needsUser가 true일 때 보기. 아니면 null.'),
    }),
  },

  코치: {
    name: 'coach_turn',
    schema: object({
      ...PLAN_PROPERTIES,
      headline: str('이번 소비를 짚는 짧은 한 문장.'),
      diagnosis: str('왜 그런지와 무엇을 바꾸면 되는지 두세 문장. 사용자가 한 말이나 관찰된 수치를 반드시 포함.'),
      firstStep: str('오늘 당장 할 수 있는 한 가지 행동.'),
      message: str('마무리 한 문장. 플랜의 category 이름을 반드시 그대로 포함. 금액은 쓰지 말 것.'),
    }),
  },

  assist: {
    name: 'cleanup_assist',
    schema: object({
      labels: {
        type: 'array',
        description: '확신이 서는 가맹점만. 모르겠으면 빼세요.',
        items: object({
          merchant: str('보내드린 가맹점 이름 그대로.'),
          category: str('사용가능카테고리 목록 중 하나.'),
        }),
      },
      rules: {
        type: 'array',
        description: '사용자가 "이런 결제는 내 소비가 아니다"라고 말한 경우에만.',
        items: object({
          text: str('사용자의 말을 한 문장으로 정리.'),
          action: { type: 'string', enum: ['business', 'settled'], description: '회사가 돌려주면 business, 사람들에게 받았으면 settled.' },
          /*
            `when` is required and non-nullable, which is the whole point of putting this job on a
            strict schema. The previous prose schema marked every sub-field "(선택)" and the model
            read that as the object itself being optional: a live run returned
            {"text":"주유소 결제는 전부 회사 출장비예요.","action":"business"} with no `when` at
            all, and the server — correctly refusing to apply a rule that matches every
            transaction — dropped it without telling anyone.
          */
          when: object({
            /* Deliberately a plain nullable string rather than an enum containing `null`: the
               combination is legal JSON Schema but needlessly exotic for a strict validator, and
               `readWhen` already rejects anything that is not weekday/weekend. */
            dayType: nullableStr('"weekday" 또는 "weekend". 평일/주말 조건이 없으면 null.'),
            bands: {
              type: ['array', 'null'],
              items: { type: 'string', enum: ['morning', 'lunch', 'afternoon', 'evening', 'night'] },
              description: '시간대 조건이 있으면. 없으면 null.',
            },
            minAmount: { type: ['number', 'null'], minimum: 0, description: '최소 금액 조건. 없으면 null.' },
            maxAmount: { type: ['number', 'null'], minimum: 0, description: '최대 금액 조건. 없으면 null.' },
            categories: {
              type: ['array', 'null'],
              items: { type: 'string' },
              description: '카테고리 조건. 반드시 사용가능카테고리 목록의 이름. 없으면 null.',
            },
            merchantContains: nullableStr(
              '가맹점 이름에 들어가는 말. 사용자가 "주유소", "스타벅스"처럼 가게를 지칭했으면 여기에 넣으세요. 없으면 null.',
            ),
          }),
        }),
      },
    }),
  },
};

/**
 * The analyst's schema with `finding.category` pinned to this user's own categories.
 *
 * Telling the model in prose which names are allowed did not hold. Two live gpt-5.4-mini runs
 * answered `{category: "월별추이"}` and `{category: "요일별"}` — it had taken the newly added
 * trend and day-of-week blocks for categories, which is an understandable reading of a payload
 * where they sit alongside 카테고리별집계. The second run did it again *after* being given the
 * exact list in the prompt and after a repair attempt, and the consultation fell through to the
 * rule-based path before the strategist had spoken at all.
 *
 * An enum ends it: the API will not return a value outside the list, so the failure cannot
 * happen rather than being discouraged from happening. `parseFinding` still checks, because a
 * schema guarantees the shape and not the truth.
 */
export function analystSchemaFor(categories: string[]): JsonSchema | null {
  if (!categories.length) return null;

  const base = SCHEMAS['분석가'].schema as Record<string, any>;
  const finding = base.properties.finding as Record<string, any>;

  return {
    ...base,
    properties: {
      ...base.properties,
      finding: {
        ...finding,
        properties: {
          ...finding.properties,
          category: {
            type: 'string',
            enum: [...categories],
            description: '관찰한 카테고리. 반드시 이 목록 안에서만 고르세요 — 입력 블록 이름은 카테고리가 아닙니다.',
          },
        },
      },
    },
  };
}

/**
 * Renames the reviewer's ASCII schema fields back to the Korean keys `verdict.ts` reads.
 *
 * Every other job already used ASCII keys, so this is a no-op for them. Kept as one function so
 * there is a single place that knows the two vocabularies are the same thing.
 */
export function toLegacyShape(job: Job, data: Record<string, unknown>): Record<string, unknown> {
  if (job !== '검토관') return data;
  const { conflictsWithUser, quote, missingReplacementCost, exceedsRollup, sustainabilityConcern, concernGround, ...rest } =
    data;
  return {
    ...rest,
    사용자발언과충돌: conflictsWithUser,
    인용: quote,
    대체비용누락: missingReplacementCost,
    집계초과: exceedsRollup,
    지속가능성우려: sustainabilityConcern,
    우려근거: concernGround,
  };
}

/**
 * Drops nulls so the existing validators see an absent field rather than a null one.
 *
 * Strict schemas have no optional fields — "no question this turn" arrives as `question: null`.
 * Every downstream reader (`text()`, `readOptions`, `parseFinding`) was written against a shape
 * where absence meant absence, and they reject `null` as malformed. Rather than teach each of
 * them about nulls, they are removed here, one level deep plus inside arrays of objects.
 */
export function compact<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => compact(item)) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (item === null || item === undefined) continue;
      out[key] = compact(item);
    }
    return out as unknown as T;
  }
  return value;
}

/** One line for the prompt, replacing the hand-written schema prose when the schema is enforced. */
export const schemaPromptLine = (job: Job) =>
  `응답은 "${SCHEMAS[job].name}" JSON 스키마로 강제됩니다. 모든 필드를 채우고, 해당 없는 선택 필드는 null로 두세요.`;

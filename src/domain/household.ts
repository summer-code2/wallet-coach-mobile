/**
 * 공식 통계 비교 — this month's food spending beside what Korean households actually spend.
 *
 * Source: 국가데이터처 「가계동향조사」, 통계표 「가구원수별 가구당 월평균 가계수지 (전국,1인이상)」
 * (KOSIS orgId 101, tblId DT_1L9V153), 전체가구, 2025년 연간. Read from KOSIS on 2026-12-09 and
 * rounded to the won. The figures are copied, never combined: a bracket the table does not
 * publish is not offered here.
 *
 * ## What is compared, and what is not
 *
 * Only food. A card statement does not hold rent, utilities, insurance or cash, so putting its
 * total beside 소비지출 would call everybody frugal. Food is mostly paid by card, and two of the
 * survey's lines match groups of this app's categories:
 *
 *  - 식사비 ← 배달 + 외식 + 카페 (meals and drinks somebody else prepared)
 *  - 식료품·비주류음료 ← 장보기
 *
 * 편의점 is left out of both: it mixes meals, groceries, tobacco and household goods, and the
 * statement does not say which. The match is this app's, not the survey's, and the card says so.
 *
 * An average is not a target. The 1인 가구 head is 50 on average, so for a person in their
 * twenties this is a reference point and nothing more — that is stated on screen too.
 */

/** 4 means "4인 이상", the bracket the table publishes. */
export type HouseholdSize = 1 | 2 | 3 | 4;

export const HOUSEHOLD_SIZES: { value: HouseholdSize; label: string }[] = [
  { value: 1, label: '1인' },
  { value: 2, label: '2인' },
  { value: 3, label: '3인' },
  { value: 4, label: '4인 이상' },
];

export const householdLabel = (size: HouseholdSize) =>
  `${HOUSEHOLD_SIZES.find((item) => item.value === size)!.label} 가구`;

export const isHouseholdSize = (value: unknown): value is HouseholdSize =>
  value === 1 || value === 2 || value === 3 || value === 4;

export const HOUSEHOLD_SOURCE = {
  agency: '국가데이터처',
  survey: '가계동향조사',
  table: '가구원수별 가구당 월평균 가계수지 (전국,1인이상)',
  year: 2025,
  url: 'https://kosis.kr/statHtml/statHtml.do?orgId=101&tblId=DT_1L9V153',
} as const;

type Line = 'meals' | 'groceries';

const OFFICIAL: Record<HouseholdSize, Record<Line, number> & { headAge: number }> = {
  1: { meals: 306_367, groceries: 235_297, headAge: 50.1 },
  2: { meals: 396_804, groceries: 475_556, headAge: 59.7 },
  3: { meals: 605_699, groceries: 589_626, headAge: 51.6 },
  4: { meals: 705_876, groceries: 697_716, headAge: 47.9 },
};

export const headAge = (size: HouseholdSize) => OFFICIAL[size].headAge;

const LINES: { key: Line; official: string; categories: string[] }[] = [
  { key: 'meals', official: '식사비', categories: ['배달', '외식', '카페'] },
  { key: 'groceries', official: '식료품·비주류음료', categories: ['장보기'] },
];

/** Shorter than this and a 30-day figure is mostly extrapolation. */
export const MIN_COMPARE_DAYS = 14;

export type HouseholdComparison = {
  key: Line;
  /** The survey's own name for the line. */
  official: string;
  /** Which of this app's categories were added up to stand beside it. */
  categories: string[];
  /** Mine, per 30 days. */
  mine: number;
  average: number;
  /** mine − average. */
  gap: number;
  /** mine ÷ average, in whole percent. */
  percent: number;
};

/** Takes rollups rather than rows so the phone and the coaches' lookup run the same arithmetic. */
export function compareHousehold(
  categories: { category: string; total: number }[],
  periodDays: number,
  size: HouseholdSize,
): HouseholdComparison[] {
  if (!(periodDays >= MIN_COMPARE_DAYS)) return [];
  return LINES.flatMap((line) => {
    const total = categories
      .filter((item) => line.categories.includes(item.category))
      .reduce((sum, item) => sum + item.total, 0);
    /* Nothing on this card is not the same as spending nothing. */
    if (total <= 0) return [];
    const mine = Math.round((total * 30) / periodDays);
    const average = OFFICIAL[size][line.key];
    return [
      {
        key: line.key,
        official: line.official,
        categories: line.categories,
        mine,
        average,
        gap: mine - average,
        percent: Math.round((mine / average) * 100),
      },
    ];
  });
}

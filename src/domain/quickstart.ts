import type { Transaction } from './transactions';

/**
 * Starting a consultation from three answers instead of a statement.
 *
 * Every other way into this app asks for a month of real card data first, and in Korea there is
 * no clean way to get it: 마이데이터 is a licensed business an individual cannot enter,
 * scraping is unlawful without that licence, 오픈뱅킹 does not carry card approvals at all, and
 * the capture routes all begin with "open your card company's app and sign in". The honest
 * reading of that is not that a cleverer capture exists — it is that the app was demanding more
 * than it needs.
 *
 * What the four roles actually argue over is the *shape* of a month: which categories repeat,
 * how often, and roughly for how much. They never see a merchant name and never use per-row
 * precision. Someone who can say "배달은 주 3~4번" has given the consultation everything it
 * needs to find a plan, in three taps, before deciding whether this app is worth a login.
 *
 * So this turns three answers into a month of the shape they described. Every figure is a
 * stated average, not an observation, and the whole month is labelled as an estimate wherever
 * it is shown — the same way the example statement is, and for the same reason: a screen that
 * cannot tell the reader whose money it is showing has no business showing it.
 *
 * The precise statement remains the better input and the app keeps asking for it — but later,
 * once the person has seen what it buys them, and for the thing it is genuinely needed for:
 * checking next month whether the promise was kept.
 */

/** Marks the month as estimated wherever a source file name is displayed. */
export const QUICKSTART_FILE_NAME = '답변으로 추정한 한 달 (실제 내역 아님)';

export type Frequency = 'none' | 'few' | 'often' | 'daily';

/** How many times a month each answer stands for. The midpoint of what the label says. */
const TIMES_PER_MONTH: Record<Frequency, number> = {
  none: 0,
  /** 주 1~2회 */
  few: 6,
  /** 주 3~4회 */
  often: 15,
  /** 거의 매일 */
  daily: 26,
};

export const FREQUENCY_LABEL: Record<Frequency, string> = {
  none: '거의 안 해요',
  few: '주 1~2번',
  often: '주 3~4번',
  daily: '거의 매일',
};

/**
 * What one go costs, and where that number comes from.
 *
 * These are deliberately plain round figures rather than anything dressed up as research. They
 * exist to turn a frequency into a plausible total, and the screen says so. A user who thinks
 * their coffee is dearer than this can say so in the consultation, which is a conversation.
 */
const UNIT_COST: Record<string, { merchant: string; amount: number }> = {
  배달: { merchant: '배달 주문', amount: 22000 },
  카페: { merchant: '카페', amount: 4800 },
  외식: { merchant: '음식점', amount: 18000 },
  편의점: { merchant: '편의점', amount: 4500 },
  쇼핑: { merchant: '쇼핑', amount: 55000 },
  택시: { merchant: '택시', amount: 12000 },
  구독: { merchant: '구독 결제', amount: 11000 },
};

/** The extra categories someone can flag as "이것도 많이 나가요". */
export const EXTRA_CATEGORIES = ['외식', '편의점', '쇼핑', '택시', '구독'] as const;
export type ExtraCategory = (typeof EXTRA_CATEGORIES)[number];

/** How often an extra runs, when the user has only said that it is one of their big ones. */
const EXTRA_TIMES_PER_MONTH: Record<ExtraCategory, number> = {
  외식: 8,
  편의점: 12,
  쇼핑: 3,
  택시: 6,
  구독: 3,
};

export type QuickAnswers = {
  배달: Frequency;
  카페: Frequency;
  extras: ExtraCategory[];
};

/**
 * The fixed costs every month has.
 *
 * Added without being asked about because leaving them out would make the estimate read as a
 * month nobody lives — and because the consultation needs at least one category it must *not*
 * touch. A plan that proposes cutting the commute is the clearest sign a coach has stopped
 * paying attention, and the roles can only be seen declining to do that if the commute is there.
 */
const FIXED: { category: string; merchant: string; amount: number; times: number }[] = [
  { category: '교통', merchant: '대중교통', amount: 2900, times: 21 },
  { category: '통신', merchant: '통신요금', amount: 66000, times: 1 },
  { category: '장보기', merchant: '장보기', amount: 48000, times: 4 },
];

/** Spreads n occurrences across a month, evenly enough to look like a life. */
function spread(times: number, month: string): string[] {
  if (times <= 0) return [];
  const days: string[] = [];
  const step = 30 / times;
  for (let index = 0; index < times; index += 1) {
    const day = Math.min(30, Math.max(1, Math.round(index * step) + 1));
    days.push(`${month}-${String(day).padStart(2, '0')}`);
  }
  return days;
}

/**
 * Builds the estimated month.
 *
 * `month` is passed in rather than read from the clock so the caller — and the tests — decide
 * which month this is a picture of.
 */
export function quickstartMonth(answers: QuickAnswers, month: string): Transaction[] {
  const rows: Transaction[] = [];
  const push = (category: string, merchant: string, amount: number, date: string) => {
    rows.push({
      date,
      merchant,
      category,
      amount,
      sourceRow: rows.length + 1,
      sourceFile: QUICKSTART_FILE_NAME,
      kind: 'spend',
    });
  };

  for (const [category, frequency] of [
    ['배달', answers.배달],
    ['카페', answers.카페],
  ] as const) {
    const unit = UNIT_COST[category];
    for (const date of spread(TIMES_PER_MONTH[frequency], month)) push(category, unit.merchant, unit.amount, date);
  }

  for (const category of answers.extras) {
    const unit = UNIT_COST[category];
    for (const date of spread(EXTRA_TIMES_PER_MONTH[category], month)) push(category, unit.merchant, unit.amount, date);
  }

  for (const fixed of FIXED) {
    for (const date of spread(fixed.times, month)) push(fixed.category, fixed.merchant, fixed.amount, date);
  }

  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

/** What the estimate adds up to, for the screen that asks the user to confirm it. */
export const quickstartTotal = (rows: Transaction[]): number =>
  rows.reduce((sum, row) => sum + row.amount, 0);

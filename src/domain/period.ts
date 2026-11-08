import type { Transaction } from './transactions';

/**
 * The period a statement covers, and what is worth saying about its shape.
 *
 * This used to *exclude* months. The reasoning was sound — an Excel export lists the original
 * purchase date of instalments still being paid off, so a 7~8월 upload could come back as
 * 3월~8월, stretch the period to 170 days, and report 19% of income for someone whose card bill
 * was 258만원. Dropping the thin months fixed that figure.
 *
 * It also meant the app quietly analysed less than it was given, and the headline total was for
 * a period the user had not chosen. That is what "이 기간에 쓴 돈이 이상하게 나와 — 한 달이든
 * 몇 달치이든 넣으면 그 기간 전체를 보고 분석해줬으면 좋겠어" is describing, and it is the
 * stronger objection: a number that silently covers a subset of what you uploaded is worse than
 * a number with a caveat on it.
 *
 * So nothing is removed any more. Everything uploaded is analysed, the period is the full range,
 * and a month that looks like instalment history leaking in is *named* rather than deleted —
 * `thin` carries it into the caveats the coaches are given and the user can see. The protection
 * survives as a statement about the data instead of an edit to it.
 */

export type MonthCount = {
  month: string;
  count: number;
  total: number;
  /** Always true now. Retained so existing readers keep compiling. */
  kept: boolean;
  /** Far fewer rows than the busiest month — probably instalment history, worth mentioning. */
  thin?: boolean;
};

export type PeriodSplit = {
  /** Every transaction uploaded. Nothing is excluded here any more. */
  kept: Transaction[];
  /**
   * Always empty.
   *
   * Kept in the shape so the callers and their tests did not all have to change on the same
   * commit as the behaviour. The next pass through `session.tsx` should delete it.
   */
  outliers: Transaction[];
  months: MonthCount[];
  period: { from: string; to: string } | null;
};

/**
 * Below this share of the busiest month's rows, a month is worth remarking on.
 *
 * Not excluding — remarking on. Two instalment rows sitting in a month next to one holding
 * forty purchases is history leaking in, and the coaches should know; a genuinely quiet month
 * is the same shape and must still be counted, which is exactly why this can no longer be a
 * deletion rule.
 */
const THIN_RATIO = 0.15;
/** Below this many rows in total there is no shape to describe. */
const MIN_ROWS_TO_JUDGE = 8;

export function splitByPeriod(transactions: Transaction[]): PeriodSplit {
  if (transactions.length === 0) {
    return { kept: [], outliers: [], months: [], period: null };
  }

  const byMonth = new Map<string, { count: number; total: number }>();
  for (const item of transactions) {
    const month = item.date.slice(0, 7);
    const row = byMonth.get(month) ?? { count: 0, total: 0 };
    row.count += 1;
    row.total += item.amount;
    byMonth.set(month, row);
  }

  const busiest = Math.max(...[...byMonth.values()].map((row) => row.count));
  const threshold = Math.max(2, Math.ceil(busiest * THIN_RATIO));
  // With few rows, or a single month, there is no shape to describe.
  const judging = transactions.length >= MIN_ROWS_TO_JUDGE && byMonth.size > 1;

  const months: MonthCount[] = [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, row]) => ({
      month,
      count: row.count,
      total: row.total,
      kept: true,
      thin: judging && row.count < threshold,
    }));

  const dates = transactions.map((item) => item.date).sort();
  return {
    kept: transactions,
    outliers: [],
    months,
    period: dates.length ? { from: dates[0], to: dates[dates.length - 1] } : null,
  };
}

/**
 * A month that looks like leftover instalment rows rather than a month of spending.
 *
 * Named for the user and for the coaches' caveats; nothing is excluded on the strength of it.
 */
export function thinMonths(split: PeriodSplit): { count: number; total: number; months: string[] } | null {
  const thin = split.months.filter((row) => row.thin);
  if (!thin.length) return null;
  return {
    count: thin.reduce((sum, row) => sum + row.count, 0),
    total: thin.reduce((sum, row) => sum + row.total, 0),
    months: thin.map((row) => row.month),
  };
}

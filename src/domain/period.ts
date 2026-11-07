import type { Transaction } from './transactions';

/**
 * Works out which dates are actually this statement's period.
 *
 * Taking min/max of every 이용일 is wrong, and wrong in a way that quietly corrupts every
 * per-month figure downstream. A real 7~8월 upload came back as 3월~8월 because the statement
 * also lists the *original purchase date* of instalments still being paid off. The period became
 * 170 days, so "월 실수령 240만원 대비" divided by 1,358만원 and reported 19% for someone whose
 * card bill was 258만원.
 *
 * The user's own description of their statements is the rule implemented here: "가장 많이 찍혀
 * 있는 달이 한 달치 카드 명세서". A month holding a handful of rows next to months holding
 * dozens is not part of the period — it is history leaking in. Note that a statement billed on
 * the 25th spans two calendar months, so two busy months are normal and both are kept.
 */

export type MonthCount = {
  month: string;
  count: number;
  total: number;
  kept: boolean;
};

export type PeriodSplit = {
  /** Transactions inside the statement period. */
  kept: Transaction[];
  /** Rows from months far outside it — typically instalments carried over from earlier purchases. */
  outliers: Transaction[];
  months: MonthCount[];
  period: { from: string; to: string } | null;
};

/**
 * A month is part of the period when it carries at least this share of the busiest month's rows.
 * Generous on purpose: a genuinely quiet month (holiday, hospital stay) must not be thrown away,
 * while two or three leftover instalment rows must be.
 */
const KEEP_RATIO = 0.15;
/** Below this many rows in total there is nothing to cluster; keep everything. */
const MIN_ROWS_TO_SPLIT = 8;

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
  const threshold = Math.max(2, Math.ceil(busiest * KEEP_RATIO));
  // With few rows, or a single month, there is no cluster to find.
  const splitting = transactions.length >= MIN_ROWS_TO_SPLIT && byMonth.size > 1;

  const months: MonthCount[] = [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, row]) => ({
      month,
      count: row.count,
      total: row.total,
      kept: !splitting || row.count >= threshold,
    }));

  const keptMonths = new Set(months.filter((row) => row.kept).map((row) => row.month));

  const kept: Transaction[] = [];
  const outliers: Transaction[] = [];
  for (const item of transactions) {
    (keptMonths.has(item.date.slice(0, 7)) ? kept : outliers).push(item);
  }

  const dates = kept.map((item) => item.date).sort();
  return {
    kept,
    outliers,
    months,
    period: dates.length ? { from: dates[0], to: dates[dates.length - 1] } : null,
  };
}

/** One sentence naming what was set aside, for the caveat shown to the user. */
export function outlierSummary(split: PeriodSplit): { count: number; total: number; months: string[] } | null {
  if (split.outliers.length === 0) return null;
  return {
    count: split.outliers.length,
    total: split.outliers.reduce((sum, item) => sum + Math.abs(item.amount), 0),
    months: split.months.filter((row) => !row.kept).map((row) => row.month),
  };
}

import type { Transaction } from './transactions';

/**
 * The shape of spending, beyond its total.
 *
 * Everything here is counted from the parsed rows, like every other figure in this app. It exists
 * because the agents were reasoning about a month from four numbers per category — total, count,
 * mean and a weekday/weekend split — and three questions a coach should be able to answer were
 * unanswerable from that: is this getting worse, which day is the problem, and is that "average"
 * a price the person actually pays.
 */

export type WeekdayCount = { day: number; label: string; count: number; total: number };
export type UnitSpread = { category: string; median: number; p90: number };
export type MonthTotal = { month: string; total: number; count: number };

const DAY_LABEL = ['일', '월', '화', '수', '목', '금', '토'];

/**
 * Occurrences and spend per day of week.
 *
 * Sunday first, and every day present even at zero — a day nobody spends on is a finding, and
 * dropping it would let "금요일이 제일 많아요" be said about a week with two observations.
 */
export function weekdayDistribution(transactions: Transaction[]): WeekdayCount[] {
  const rows: WeekdayCount[] = DAY_LABEL.map((label, day) => ({ day, label, count: 0, total: 0 }));
  for (const item of transactions) {
    if (item.amount <= 0) continue;
    const day = new Date(`${item.date}T00:00:00Z`).getUTCDay();
    const row = rows[day];
    if (!row) continue;
    row.count += 1;
    row.total += item.amount;
  }
  return rows;
}

/** Spending by calendar month, oldest first. */
export function monthlyTotals(transactions: Transaction[]): MonthTotal[] {
  const byMonth = new Map<string, { total: number; count: number }>();
  for (const item of transactions) {
    if (item.amount <= 0) continue;
    const month = item.date.slice(0, 7);
    const row = byMonth.get(month) ?? { total: 0, count: 0 };
    row.total += item.amount;
    row.count += 1;
    byMonth.set(month, row);
  }
  return [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, row]) => ({ month, total: Math.round(row.total), count: row.count }));
}

/** The value at a percentile of a sorted list, by nearest rank. */
function percentile(sorted: number[], fraction: number): number {
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
  return sorted[index];
}

/**
 * What one occurrence of each category typically costs, and what the expensive end looks like.
 *
 * The mean is already sent and is already what `assertGrounded` bounds a plan against; this is
 * what stops the mean from being read as a typical price. A category of eleven 2,000원 coffees
 * and one 67,400원 grocery run has a mean of 7,450원 and a median of 2,000원, and a plan priced
 * at the mean would promise savings the person will never see.
 */
export function unitSpread(transactions: Transaction[], limit = 12): UnitSpread[] {
  const byCategory = new Map<string, number[]>();
  for (const item of transactions) {
    if (item.amount <= 0) continue;
    const amounts = byCategory.get(item.category) ?? [];
    amounts.push(item.amount);
    byCategory.set(item.category, amounts);
  }

  return [...byCategory.entries()]
    .map(([category, amounts]) => {
      const sorted = [...amounts].sort((a, b) => a - b);
      return {
        category,
        median: Math.round(percentile(sorted, 0.5)),
        p90: Math.round(percentile(sorted, 0.9)),
        weight: sorted.reduce((sum, value) => sum + value, 0),
      };
    })
    .sort((a, b) => b.weight - a.weight)
    .slice(0, limit)
    .map(({ category, median, p90 }) => ({ category, median, p90 }));
}

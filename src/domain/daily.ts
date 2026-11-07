import { daysBetween } from './format';
import type { Transaction } from './transactions';

/**
 * Spending per calendar day across the analysed period.
 *
 * Computed here, in code, from the parsed rows — like every other figure in this app, and for
 * the same reason: a model asked "which days did they spend most?" will produce a plausible
 * answer about days that are not in the file.
 *
 * Days with no spending are included as zeroes rather than skipped. A strip that silently drops
 * them compresses a quiet fortnight into nothing and makes an irregular month look steady, which
 * is the opposite of what the chart is for.
 */

export type DayTotal = {
  /** YYYY-MM-DD. */
  date: string;
  total: number;
  count: number;
  weekend: boolean;
};

const WEEKEND = new Set([0, 6]);

export function dailyTotals(transactions: Transaction[], period: { from: string; to: string } | null): DayTotal[] {
  if (!period || !transactions.length) return [];

  const span = daysBetween(period.from, period.to);
  /* A year of statements would make a 365-column strip no phone can render legibly; past ~92
     days the caller should be showing months instead, so this refuses rather than squeezing. */
  if (span <= 0 || span > 92) return [];

  const byDay = new Map<string, { total: number; count: number }>();
  for (const item of transactions) {
    // Refunds net against the day they land on, so a cancelled charge leaves no phantom column.
    const row = byDay.get(item.date) ?? { total: 0, count: 0 };
    row.total += item.amount;
    row.count += 1;
    byDay.set(item.date, row);
  }

  const start = Date.parse(period.from + 'T00:00:00Z');
  return Array.from({ length: span }, (_, offset) => {
    const at = new Date(start + offset * 86400000);
    const date = at.toISOString().slice(0, 10);
    const row = byDay.get(date) ?? { total: 0, count: 0 };
    return {
      date,
      total: Math.max(0, row.total),
      count: row.count,
      weekend: WEEKEND.has(at.getUTCDay()),
    };
  });
}

/** The busiest single day, for naming it next to the strip. */
export const peakDay = (days: DayTotal[]): DayTotal | null =>
  days.reduce<DayTotal | null>((best, day) => (!best || day.total > best.total ? day : best), null);

/** Mean spend across every day of the period, zero-spend days included. */
export const dailyMean = (days: DayTotal[]): number =>
  days.length ? Math.round(days.reduce((sum, day) => sum + day.total, 0) / days.length) : 0;

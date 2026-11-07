import { isWeekend, timeBand, TIME_BAND_LABEL, type TimeBand, type Transaction } from './transactions';

/**
 * The behavioural facts an agent needs to say something worth reading.
 *
 * Given only category totals and counts, the best a coach can produce is "카페 소비가 많으니
 * 줄여보세요" — which is what it produced. The observation the user actually wants back is
 * "하루에 두 번 가신 날이 12일 있고, 두 번째는 대부분 오후예요". That needs per-day counts and a
 * time-of-day split, so they are computed here, in code, from the rows themselves.
 *
 * Every field degrades: statements with 이용일 and no clock time simply produce `bands: null`,
 * and nothing downstream may assume otherwise.
 */

export type BandCount = { band: TimeBand; label: string; count: number; total: number };

export type CategoryPattern = {
  category: string;
  count: number;
  total: number;
  /** Distinct calendar days this category appeared on. */
  activeDays: number;
  /** Days it appeared on more than once — the "하루에 두 번" observation. */
  repeatDays: number;
  /** Busiest single day's count. */
  mostInOneDay: number;
  weekdayCount: number;
  weekendCount: number;
  /** Null when the statement carried no times at all for this category. */
  bands: BandCount[] | null;
  /** The band holding the most occurrences, when times exist. */
  peakBand: BandCount | null;
};

export function categoryPatterns(transactions: Transaction[], limit = 6): CategoryPattern[] {
  const byCategory = new Map<string, Transaction[]>();
  for (const item of transactions) {
    if (item.amount <= 0) continue;
    const rows = byCategory.get(item.category) ?? [];
    rows.push(item);
    byCategory.set(item.category, rows);
  }

  return [...byCategory.entries()]
    .map(([category, rows]) => {
      const perDay = new Map<string, number>();
      for (const item of rows) perDay.set(item.date, (perDay.get(item.date) ?? 0) + 1);
      const dayCounts = [...perDay.values()];

      const timed = rows.filter((item) => timeBand(item.time));
      const bandTotals = new Map<TimeBand, { count: number; total: number }>();
      for (const item of timed) {
        const band = timeBand(item.time)!;
        const row = bandTotals.get(band) ?? { count: 0, total: 0 };
        row.count += 1;
        row.total += item.amount;
        bandTotals.set(band, row);
      }

      const bands: BandCount[] | null = timed.length
        ? [...bandTotals.entries()]
            .map(([band, row]) => ({ band, label: TIME_BAND_LABEL[band], ...row }))
            .sort((a, b) => b.count - a.count)
        : null;

      return {
        category,
        count: rows.length,
        total: rows.reduce((sum, item) => sum + item.amount, 0),
        activeDays: perDay.size,
        repeatDays: dayCounts.filter((count) => count >= 2).length,
        mostInOneDay: dayCounts.length ? Math.max(...dayCounts) : 0,
        weekdayCount: rows.filter((item) => !isWeekend(item.date)).length,
        weekendCount: rows.filter((item) => isWeekend(item.date)).length,
        bands,
        peakBand: bands?.[0] ?? null,
      };
    })
    .sort((a, b) => b.total - a.total)
    .slice(0, limit);
}

/** True when any row in the upload carried a clock time. */
export const hasTimes = (transactions: Transaction[]) => transactions.some((item) => Boolean(item.time));

/**
 * The habit, in sentences a person recognises.
 *
 * Same figures the agents reason over, phrased for the report instead of for a prompt. Each line
 * is skipped rather than guessed when the data cannot support it — a statement with no clock
 * times simply produces no time-of-day line.
 */
export function habitLines(pattern: CategoryPattern): string[] {
  const lines: string[] = [];

  if (pattern.repeatDays > 0) {
    lines.push(`같은 날 두 번 이상 쓴 날이 ${pattern.repeatDays}일 있어요 (최대 하루 ${pattern.mostInOneDay}번).`);
  }

  const total = pattern.weekdayCount + pattern.weekendCount;
  if (total > 0 && pattern.weekendCount > 0 && pattern.weekdayCount > 0) {
    const weekendShare = Math.round((pattern.weekendCount / total) * 100);
    // Weekends are 2 of 7 days, so ~29% is the neutral point; only call it out when it is lopsided.
    if (weekendShare >= 45) lines.push(`주말에 몰려 있어요 (${pattern.weekendCount}번 / 전체 ${total}번).`);
    else if (weekendShare <= 15) lines.push(`거의 평일에만 써요 (${pattern.weekdayCount}번 / 전체 ${total}번).`);
  }

  if (pattern.peakBand && pattern.bands && pattern.bands.length > 1) {
    const share = Math.round((pattern.peakBand.count / pattern.count) * 100);
    if (share >= 40) lines.push(`${pattern.peakBand.label}에 가장 많아요 (${pattern.peakBand.count}번, ${share}%).`);
  }

  if (pattern.activeDays > 0) {
    lines.push(`${pattern.activeDays}일에 걸쳐 ${pattern.count}번 쓰셨어요.`);
  }

  return lines.slice(0, 3);
}

import { daysBetween } from './format';
import { compareToIncome, type IncomeView, type Profile } from './profile';
import type { Analysis, Transaction } from './transactions';

/**
 * The headline the user sees instead of a transaction table.
 *
 * Every number here is computed from the parsed rows — no model is involved. The point of this
 * rebuild is that the first screen after upload answers "어디에 많이 썼나" in one glance, and the
 * raw rows stay folded away for anyone who wants to check them.
 */

export type CategoryShare = {
  category: string;
  total: number;
  count: number;
  /** Share of net spending, 0–1. */
  share: number;
  /** Mean cost of one occurrence. */
  unitAmount: number;
  /** Share of one month's take-home pay, 0–1. Null when pay was not shared. */
  shareOfIncome: number | null;
};

export type DataCaveat = { label: string; detail: string };

export type Summary = {
  period: { from: string; to: string; days: number } | null;
  /** Days used for all per-month scaling; 30 when the period is unknown. */
  periodDays: number;
  fileCount: number;
  transactionCount: number;
  netTotal: number;
  /** Net spending scaled to a 30-day month, so a 45-day upload still reads as a monthly figure. */
  monthlyPace: number;
  /** Every category, biggest first, except 미분류 which is always last. */
  categories: CategoryShare[];
  /**
   * The biggest *classified* category. 미분류 is never the answer to "가장 많이 쓴 곳" — it is
   * not a place the user spent money, it is a gap in what we know, and naming it as the headline
   * tells them nothing they can act on.
   */
  top: CategoryShare | null;
  /** The 미분류 bucket, surfaced separately so it reads as work to do rather than a result. */
  unclassified: CategoryShare | null;
  /** Spending that recurred at the same merchant, by category, with merchant names kept local. */
  repeated: { category: string; count: number; total: number }[];
  income: IncomeView | null;
  /** Things the user should know before trusting the numbers. Empty when the data is clean. */
  caveats: DataCaveat[];
};

const PERIOD_FALLBACK_DAYS = 30;

export type MerchantRow = { merchant: string; category: string; total: number; count: number };

/**
 * One row per merchant, biggest spend first. Used only for the two things the user may need to
 * correct — a work expense to exclude, and a 미분류 merchant to label — and never sent anywhere.
 */
export function merchantRollup(transactions: Transaction[]): MerchantRow[] {
  const rows = new Map<string, MerchantRow>();
  for (const item of transactions) {
    const row = rows.get(item.merchant) ?? { merchant: item.merchant, category: item.category, total: 0, count: 0 };
    row.total += item.amount;
    row.count += 1;
    // A merchant's category can differ per row once the user relabels; show the latest.
    row.category = item.category;
    rows.set(item.merchant, row);
  }
  return [...rows.values()].sort((a, b) => b.total - a.total);
}

export const UNCLASSIFIED = '미분류';

export function buildSummary(
  analysis: Analysis,
  profile: Profile,
  options: {
    fileCount: number;
    skippedRows: number;
    excludedTotal: number;
    /** Months that look like instalment history rather than spending — see domain/period.ts. */
    thin?: { count: number; total: number; months: string[] } | null;
  },
): Summary {
  const days = analysis.period ? daysBetween(analysis.period.from, analysis.period.to) : 0;
  const periodDays = days > 0 ? days : PERIOD_FALLBACK_DAYS;

  // Shares are taken over positive spending only: a refunded category must not produce a
  // negative share, and the denominator has to be the spending the user can act on.
  const positive = analysis.categories.filter((item) => item.total > 0);
  const base = positive.reduce((sum, item) => sum + item.total, 0);
  const monthlyFactor = 30 / periodDays;

  const categories: CategoryShare[] = positive
    .map((item) => ({
      category: item.category,
      total: item.total,
      count: item.count,
      share: base > 0 ? item.total / base : 0,
      unitAmount: Math.round(item.total / Math.max(1, item.count)),
      shareOfIncome:
        profile.monthlyIncome && profile.monthlyIncome > 0
          ? (item.total * monthlyFactor) / profile.monthlyIncome
          : null,
    }))
    // 미분류 is pinned last however large it is: it is a gap, not a ranking entry.
    .sort((a, b) => {
      if (a.category === UNCLASSIFIED) return 1;
      if (b.category === UNCLASSIFIED) return -1;
      return b.total - a.total;
    });

  const caveats: DataCaveat[] = [];

  /* Named, not removed. Everything uploaded is counted; this says which part of the range
     looks like it came along for the ride. */
  if (options.thin && options.thin.count > 0) {
    caveats.push({
      label: `${options.thin.months.join(', ')}은 거래가 몇 건뿐이에요`,
      detail:
        '이전에 산 물건의 할부 원거래일이 함께 찍힌 것일 수 있어요. 분석에는 그대로 포함했으니, ' +
        '그 달 금액이 평소와 다르면 참고해 주세요.',
    });
  }

  const unclassified = categories.find((item) => item.category === UNCLASSIFIED) ?? null;
  if (unclassified && unclassified.share >= 0.1) {
    caveats.push({
      label: `분류하지 못한 지출이 ${Math.round(unclassified.share * 100)}%`,
      detail: '어디에 쓴 돈인지 알려주시면 진단이 정확해집니다. 「정리하기」에서 몇 개만 골라주세요.',
    });
  }
  if (options.skippedRows > 0) {
    caveats.push({
      label: `읽지 못한 행 ${options.skippedRows}개`,
      detail: '합계 행이나 형식이 다른 행은 분석에서 빠졌습니다. 아래에서 이유를 볼 수 있어요.',
    });
  }
  if (analysis.duplicateGroups.length > 0) {
    const rows = analysis.duplicateGroups.reduce((sum, group) => sum + group.count, 0);
    caveats.push({
      label: `같은 결제로 보이는 행 ${rows}개`,
      detail: '날짜·사용처·금액이 똑같은 행이 있어요. 파일을 겹쳐 올렸는지 확인해 주세요.',
    });
  }
  if (options.excludedTotal > 0) {
    caveats.push({
      label: '내 소비에서 뺀 금액이 있습니다',
      detail: '업무·출장비나 정산받은 금액은 분석에서 제외했습니다.',
    });
  }
  if (days > 0 && days < 20) {
    caveats.push({
      label: `분석 기간이 ${days}일입니다`,
      detail: '기간이 짧으면 월 단위 추정이 흔들립니다. 지난달 파일도 함께 올리면 좋아요.',
    });
  }

  return {
    period: analysis.period ? { ...analysis.period, days } : null,
    periodDays,
    fileCount: options.fileCount,
    transactionCount: analysis.transactionCount,
    netTotal: analysis.netTotal,
    monthlyPace: Math.round(analysis.netTotal * (30 / periodDays)),
    categories,
    top: categories.find((item) => item.category !== UNCLASSIFIED) ?? null,
    unclassified,
    // Merchant names are deliberately dropped here: the agents only ever need to know that a
    // category recurred, and this is the shape that gets sent to the model.
    repeated: analysis.repeatedMerchants
      .filter((item) => item.total > 0)
      .reduce<{ category: string; count: number; total: number }[]>((rows, item) => {
        const row = rows.find((candidate) => candidate.category === item.category);
        if (row) {
          row.count += item.count;
          row.total += item.total;
        } else {
          rows.push({ category: item.category, count: item.count, total: item.total });
        }
        return rows;
      }, [])
      .sort((a, b) => b.count - a.count || b.total - a.total),
    /*
       Suppressed when the range is padded by what look like instalment original-purchase dates.
       The comparison divides the total by the span in days, so those rows stretch the span and
       understate the month — the original bug reported 19% of income for someone whose card
       bill was more than their pay. Everything uploaded is still counted and still shown; it is
       only this one derived ratio that cannot be trusted, and a number nobody can act on is
       worse than its absence plus the caveat above.
    */
    income: options.thin?.count ? null : compareToIncome(analysis.netTotal, profile.monthlyIncome, periodDays),
    caveats,
  };
}

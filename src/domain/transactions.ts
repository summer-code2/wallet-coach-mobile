export type Transaction = {
  /** Normalized to YYYY-MM-DD. */
  date: string;
  /**
   * HH:MM, when the statement carried one. Many exports use 이용일시 and include it; many use
   * 이용일 and do not. Everything downstream must work without it — it is what lets an agent say
   * "아침에 마시는 커피" instead of guessing, and is simply absent otherwise.
   */
  time?: string;
  merchant: string;
  /**
   * What this app considers the category: the card company's own label when there is one, the
   * keyword classifier's guess otherwise, and whatever the user corrected it to after that.
   * This is the field everything downstream aggregates on.
   */
  category: string;
  /**
   * The card company's own classification, kept verbatim and never overwritten.
   *
   * Separate from `category` because the two answer different questions. 현대카드 calls a
   * convenience-store run 편의점 whether or not this user thinks of it that way, and once the
   * user relabels it the original is the only way to tell what the statement actually said.
   * Absent for uploaded files with no 업종 column.
   */
  issuerCategory?: string;
  /** Positive for spending, negative for a refund or cancellation. */
  amount: number;
  /** Source row number in the uploaded file, 1-based, for user-facing traceability. */
  sourceRow: number;
  /** Which uploaded file this row came from, since several can be merged into one analysis. */
  sourceFile: string;
  kind: 'spend' | 'refund';
};

export type SkippedRow = { sourceRow: number; reason: string };

export type CategorySummary = { category: string; total: number; count: number };
export type RepeatedMerchant = { merchant: string; category: string; count: number; total: number };

export type Analysis = {
  /** Sum of spending rows only. */
  spendTotal: number;
  /** Absolute sum of refund/cancellation rows. */
  refundTotal: number;
  /** spendTotal - refundTotal. */
  netTotal: number;
  transactionCount: number;
  spendCount: number;
  refundCount: number;
  categories: CategorySummary[];
  repeatedMerchants: RepeatedMerchant[];
  monthly: { month: string; total: number }[];
  /** Exact duplicate rows (same date, merchant and amount) kept in the totals but surfaced for review. */
  duplicateGroups: { date: string; merchant: string; amount: number; count: number; sourceRows: number[] }[];
  period: { from: string; to: string } | null;
};

const CANCEL_KEYWORDS = ['취소', '환불', '반품', '승인취소', '매출취소', '결제취소', 'refund', 'cancel'];
const SUMMARY_KEYWORDS = ['합계', '총계', '소계', '총액', '누계', '잔액', '총 이용금액', 'total', 'subtotal'];

export const isCancelText = (text: string) => CANCEL_KEYWORDS.some((word) => text.includes(word));
export const isSummaryText = (text: string) => SUMMARY_KEYWORDS.some((word) => text.toLowerCase().includes(word.toLowerCase()));

const pad = (value: number) => String(value).padStart(2, '0');

/**
 * Card and bank exports use many date spellings. Returns YYYY-MM-DD, or null when the value
 * is not an unambiguous calendar date (a year is required, so "10/05" is rejected on purpose).
 */
export function normalizeDate(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;

  // Drop a trailing time component ("2026-10-05 14:23:11", "2026-10-05T14:23"), then fold the
  // Korean 년/월/일 spelling onto the same separator form. Order matters: splitting on the first
  // space would otherwise truncate "2026년 10월 5일" to "2026년".
  const dateOnly = text
    .replace(/[ T]\d{1,2}:\d{2}(:\d{2})?.*$/, '')
    .replace(/\s*년\s*/, '.')
    .replace(/\s*월\s*/, '.')
    .replace(/\s*일\s*$/, '')
    .trim();

  const build = (year: number, month: number, day: number) => {
    if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return null;
    const date = new Date(Date.UTC(year, month - 1, day));
    // Rejects impossible days such as 2026-02-30 that would otherwise roll over.
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return `${year}-${pad(month)}-${pad(day)}`;
  };

  const separated = dateOnly.match(/^(\d{2,4})[.\-/]\s*(\d{1,2})[.\-/]\s*(\d{1,2})$/);
  if (separated) {
    const year = Number(separated[1]);
    return build(year < 100 ? 2000 + year : year, Number(separated[2]), Number(separated[3]));
  }

  const compact = dateOnly.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compact) return build(Number(compact[1]), Number(compact[2]), Number(compact[3]));

  return null;
}

/**
 * Pulls HH:MM out of a 이용일시 cell, or null when it carries no time.
 *
 * Deliberately separate from `normalizeDate`, which drops the time component. Changing that
 * function's contract would ripple through every parser test, and the date remains the only
 * field anything is required to have.
 */
export function extractTime(raw: string): string | null {
  // Anchored to a boundary so "2026-10-05" cannot be read as a time, and bounded so "10:70" fails.
  const match = raw.trim().match(/(?:^|[\sT])([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?!\d)/);
  if (!match) return null;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

export type TimeBand = 'morning' | 'lunch' | 'afternoon' | 'evening' | 'night';

export const TIME_BAND_LABEL: Record<TimeBand, string> = {
  morning: '오전',
  lunch: '점심',
  afternoon: '오후',
  evening: '저녁',
  night: '심야',
};

/** Buckets HH:MM into the bands people actually talk about. */
export function timeBand(time: string | undefined): TimeBand | null {
  if (!time) return null;
  const hour = Number(time.slice(0, 2));
  if (!Number.isInteger(hour)) return null;
  // 11시에 마신 커피는 점심이 아니라 오전이다. 점심은 12~13시대로 좁게 잡는다.
  if (hour < 5) return 'night';
  if (hour < 12) return 'morning';
  if (hour < 14) return 'lunch';
  if (hour < 18) return 'afternoon';
  if (hour < 22) return 'evening';
  return 'night';
}

/** Saturday or Sunday, from the normalized date. */
export function isWeekend(date: string): boolean {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
}

/** Parses "12,000", "₩12,000", "12000원", "-12,000" and "(12,000)" (parentheses mean negative). */
export function parseAmount(raw: string): number | null {
  const text = raw.trim();
  if (!text) return null;
  const parenthesized = /^\(.*\)$/.test(text);
  const cleaned = text.replace(/[(),₩원\s]/g, '').replace(/KRW/gi, '');
  if (!cleaned || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  return parenthesized ? -Math.abs(value) : value;
}

export function analyzeTransactions(transactions: Transaction[]): Analysis {
  const categoryMap = new Map<string, CategorySummary>();
  const merchantMap = new Map<string, RepeatedMerchant>();
  const monthMap = new Map<string, number>();
  const duplicateMap = new Map<string, { date: string; merchant: string; amount: number; sourceRows: number[] }>();

  let spendTotal = 0;
  let refundTotal = 0;
  let spendCount = 0;
  let refundCount = 0;

  for (const transaction of transactions) {
    if (transaction.kind === 'refund') {
      refundTotal += Math.abs(transaction.amount);
      refundCount += 1;
    } else {
      spendTotal += transaction.amount;
      spendCount += 1;
    }

    // Category and merchant rollups net refunds against spending so a cancelled charge does not
    // leave phantom spending behind.
    const category = categoryMap.get(transaction.category) ?? { category: transaction.category, total: 0, count: 0 };
    category.total += transaction.amount;
    category.count += 1;
    categoryMap.set(transaction.category, category);

    const merchant = merchantMap.get(transaction.merchant) ?? { merchant: transaction.merchant, category: transaction.category, count: 0, total: 0 };
    merchant.count += 1;
    merchant.total += transaction.amount;
    merchantMap.set(transaction.merchant, merchant);

    const month = transaction.date.slice(0, 7);
    monthMap.set(month, (monthMap.get(month) ?? 0) + transaction.amount);

    // The clock time is part of the key where the statement has one: two 2,500원 purchases at
    // the same canteen at 08:10 and 15:50 are two coffees, not a double charge. A genuine
    // double charge carries the same timestamp, so it is still caught; statements without
    // times fall back to the old date+merchant+amount key.
    const key = `${transaction.date}|${transaction.time ?? ''}|${transaction.merchant}|${transaction.amount}`;
    const duplicate = duplicateMap.get(key) ?? { date: transaction.date, merchant: transaction.merchant, amount: transaction.amount, sourceRows: [] };
    duplicate.sourceRows.push(transaction.sourceRow);
    duplicateMap.set(key, duplicate);
  }

  const dates = transactions.map((item) => item.date).sort();

  return {
    spendTotal,
    refundTotal,
    netTotal: spendTotal - refundTotal,
    transactionCount: transactions.length,
    spendCount,
    refundCount,
    categories: [...categoryMap.values()].sort((a, b) => b.total - a.total),
    repeatedMerchants: [...merchantMap.values()].filter((item) => item.count >= 2).sort((a, b) => b.count - a.count || b.total - a.total),
    monthly: [...monthMap.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, total]) => ({ month, total })),
    duplicateGroups: [...duplicateMap.values()]
      .filter((item) => item.sourceRows.length >= 2)
      .map((item) => ({ ...item, count: item.sourceRows.length }))
      .sort((a, b) => b.count - a.count),
    period: dates.length ? { from: dates[0], to: dates[dates.length - 1] } : null,
  };
}

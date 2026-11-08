import { UNCLASSIFIED } from './summary';
import type { Transaction } from './transactions';

/**
 * Turns a list of transactions into the short, tickable list the 정리하기 screen shows.
 *
 * The screen it replaces asked the user to pick from a dropdown, once per merchant, down a list
 * of every merchant in the file. With a real statement that is sixty decisions, and the user
 * stopped doing it. Two things make it short enough to finish:
 *
 *  1. branches collapse — `GS25 역삼점` and `GS25 선릉점` are one row, decided once;
 *  2. the list is cut at the point where the remaining rows stop mattering to the total.
 */

/** Company-form prefixes that would otherwise become everyone's stem. */
const CORPORATE_PREFIX = /^(\(주\)|㈜|주식회사|\(유\)|유한회사)\s*/;

/**
 * The part of a merchant name that identifies the brand rather than the branch.
 *
 * Korean card statements are overwhelmingly "브랜드 지점" , so the first token is the brand.
 * A single-token name is left whole: 통계청구내매점 is not a branch of 통계청구내.
 */
export function merchantStem(name: string): string {
  const trimmed = name.trim().replace(CORPORATE_PREFIX, '').replace(/\s+/g, ' ');
  if (!trimmed) return name.trim();
  const [first] = trimmed.split(' ');
  return first.length >= 2 ? first : trimmed;
}

export type MerchantGroup = {
  /** Stable key — the stem. */
  key: string;
  /** What to show: the full name for a lone merchant, the stem plus a count for a collapsed one. */
  label: string;
  /** Every merchant name this row decides for. */
  merchants: string[];
  total: number;
  count: number;
  /** The category these transactions currently carry, or 미분류. */
  category: string;
  unclassified: boolean;
};

export function groupMerchants(transactions: Transaction[]): MerchantGroup[] {
  const byStem = new Map<
    string,
    { merchants: Map<string, number>; total: number; count: number; categories: Map<string, number> }
  >();

  for (const item of transactions) {
    if (item.amount <= 0) continue; // refunds are not a thing to classify
    const stem = merchantStem(item.merchant);
    const row = byStem.get(stem) ?? { merchants: new Map(), total: 0, count: 0, categories: new Map() };
    row.merchants.set(item.merchant, (row.merchants.get(item.merchant) ?? 0) + item.amount);
    row.total += item.amount;
    row.count += 1;
    row.categories.set(item.category, (row.categories.get(item.category) ?? 0) + item.amount);
    byStem.set(stem, row);
  }

  return [...byStem.entries()]
    .map(([key, row]) => {
      const merchants = [...row.merchants.keys()];
      // The dominant category by money, so one stray row does not relabel the group.
      const category =
        [...row.categories.entries()].sort(([, a], [, b]) => b - a)[0]?.[0] ?? UNCLASSIFIED;
      return {
        key,
        label: merchants.length === 1 ? merchants[0] : `${key} 외 ${merchants.length}곳`,
        merchants,
        total: row.total,
        count: row.count,
        category,
        unclassified: category === UNCLASSIFIED,
      };
    })
    .sort((a, b) => b.total - a.total);
}

/**
 * Splits the list at the point where the rest stops being worth the user's attention.
 *
 * Everything is still reachable — `rest` goes behind a "더 보기" — but the default view holds the
 * rows that decide the answer. Unclassified rows are always in focus regardless of size, because
 * those are the ones the analysis is actually blocked on.
 */
export function focusGroups(
  groups: MerchantGroup[],
  { ratio = 0.8, max = 12 }: { ratio?: number; max?: number } = {},
): { focus: MerchantGroup[]; rest: MerchantGroup[] } {
  const total = groups.reduce((sum, group) => sum + group.total, 0);
  if (total <= 0) return { focus: groups, rest: [] };

  /* Anything the categoriser already placed is not a question, however much money it is. The
     focus list is the app's unanswered questions; a recognised 편의점 run belongs under 더 보기
     with everything else the user may still want to re-label. */
  const unknown = groups.filter((group) => group.unclassified);
  if (unknown.length) {
    const known = groups.filter((group) => !group.unclassified);
    return { focus: unknown.slice(0, max), rest: [...unknown.slice(max), ...known] };
  }

  const focus: MerchantGroup[] = [];
  let running = 0;

  for (const group of groups) {
    const enoughMoney = running / total >= ratio;
    const full = focus.length >= max;
    if ((enoughMoney || full) && !group.unclassified) continue;
    focus.push(group);
    running += group.total;
  }

  const chosen = new Set(focus.map((group) => group.key));
  return { focus, rest: groups.filter((group) => !chosen.has(group.key)) };
}

/** How much of the spending the user has actually accounted for. */
export function cleanupProgress(
  groups: MerchantGroup[],
  decided: (group: MerchantGroup) => boolean,
): { done: number; total: number; share: number } {
  const total = groups.reduce((sum, group) => sum + group.total, 0);
  const done = groups.filter(decided).reduce((sum, group) => sum + group.total, 0);
  return { done, total, share: total > 0 ? done / total : 1 };
}

/**
 * Other merchants that share a word with one the user has just labelled.
 *
 * This is what makes teaching the app worthwhile: naming 통계청구내매점 as 카페 should offer to
 * settle every other 매점 in the file at the same time, rather than asking again for each.
 */
export function similarUnlabelled(
  groups: MerchantGroup[],
  labelled: MerchantGroup,
  minTokenLength = 2,
): MerchantGroup[] {
  const tokens = [...new Set(tokenise(labelled.key))].filter((token) => token.length >= minTokenLength);
  if (!tokens.length) return [];

  return groups.filter(
    (group) =>
      group.key !== labelled.key &&
      group.unclassified &&
      tokens.some((token) => group.key.includes(token)),
  );
}

/** Trailing word-chunks of a Korean merchant name: 통계청구내매점 → 매점, 내매점, 구내매점 … */
function tokenise(name: string): string[] {
  const clean = name.replace(/[^가-힣a-zA-Z0-9]/g, '');
  const tokens: string[] = [];
  for (let length = 2; length <= Math.min(4, clean.length - 1); length += 1) {
    tokens.push(clean.slice(-length));
  }
  return tokens;
}

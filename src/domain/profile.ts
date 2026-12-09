import type { HouseholdSize } from './household';
import { isWeekend, timeBand, TIME_BAND_LABEL, type TimeBand, type Transaction } from './transactions';

/**
 * The few things the statement cannot tell us and only the user can.
 *
 * These are collected as plain form inputs, never as agent questions. The agents' job is to
 * reason about what to keep and what to cut; asking them to also extract take-home pay turns a
 * consultation into an interrogation, and the answer is a fact, not a judgement.
 */

export type Exclusion = 'business' | 'settled';

export const EXCLUSION_LABEL: Record<Exclusion, string> = {
  business: '업무·출장비',
  settled: '정산받음',
};

export const EXCLUSION_HINT: Record<Exclusion, string> = {
  business: '회사에서 돌려받으니 전액 뺍니다.',
  settled: '여럿이 먹고 돌려받았으니 내 몫 1인분만 남깁니다.',
};

/** Default cost of one person's share of a meal, when the group size is unknown. */
export const DEFAULT_SHARE_PER_PERSON = 11_000;

/**
 * A rule the user described in their own words, turned into something the code can match.
 *
 * "평일 점심에 2만원 넘게 쓴 건 여럿이 먹고 정산받은 거예요" becomes
 * `{ dayType: 'weekday', bands: ['lunch'], minAmount: 20000 }` with action 'settled'. The model
 * only ever produces this shape; which transactions it touches, and what that does to the
 * totals, is decided here.
 */
export type RuleWhen = {
  dayType?: 'weekday' | 'weekend';
  bands?: TimeBand[];
  minAmount?: number;
  maxAmount?: number;
  categories?: string[];
  merchantContains?: string;
};

export type Rule = {
  id: string;
  /** The user's own sentence, shown back to them so a rule is never anonymous. */
  text: string;
  when: RuleWhen;
  action: Exclusion;
};

/**
 * A rule's conditions in words, without the sentence the user typed.
 *
 * Used where a rule has to be described to something other than its author: the agents are told
 * what the user has already excluded so they stop proposing cuts to it, and that is a fact about
 * the data, not a quote. Keeping the two apart is what lets the structured effect be sent while
 * the free text stays on the phone.
 */
export function describeRule(when: RuleWhen): string {
  const won = (value: number) => `${value.toLocaleString('ko-KR')}원`;
  const parts: string[] = [];

  if (when.dayType) parts.push(when.dayType === 'weekend' ? '주말' : '평일');
  if (when.bands?.length) parts.push(when.bands.map((band) => TIME_BAND_LABEL[band]).join('·'));
  if (when.categories?.length) parts.push(when.categories.join('·'));
  if (when.merchantContains) parts.push(`가맹점명에 "${when.merchantContains}" 포함`);
  if (when.minAmount !== undefined && when.maxAmount !== undefined) {
    parts.push(`${won(when.minAmount)}~${won(when.maxAmount)}`);
  } else if (when.minAmount !== undefined) {
    parts.push(`${won(when.minAmount)} 초과`);
  } else if (when.maxAmount !== undefined) {
    parts.push(`${won(when.maxAmount)} 이하`);
  }

  return parts.length ? parts.join(' · ') : '조건 없음';
}

export function matchesRule(transaction: Transaction, rule: Rule): boolean {
  const { when } = rule;
  // An empty condition would quietly swallow every transaction.
  if (Object.keys(when).length === 0) return false;

  if (when.dayType) {
    const weekend = isWeekend(transaction.date);
    if ((when.dayType === 'weekend') !== weekend) return false;
  }
  if (when.bands?.length) {
    const band = timeBand(transaction.time);
    // No clock time means the rule cannot be shown to apply; it is not applied.
    if (!band || !when.bands.includes(band)) return false;
  }
  const amount = Math.abs(transaction.amount);
  if (when.minAmount !== undefined && amount < when.minAmount) return false;
  if (when.maxAmount !== undefined && amount > when.maxAmount) return false;
  if (when.categories?.length && !when.categories.includes(transaction.category)) return false;
  if (when.merchantContains && !transaction.merchant.includes(when.merchantContains)) return false;

  return true;
}

export type Profile = {
  /** Take-home pay per month. Optional — the analysis works without it. */
  monthlyIncome: number | null;
  /** People living together, for the official-statistics comparison. Optional, like income. */
  household?: HouseholdSize | null;
  /** Merchants whose spending is not the user's own, keyed by merchant name. */
  excluded: Record<string, Exclusion>;
  /** Manual category labels, keyed by merchant name. */
  labels: Record<string, string>;
  /** Rules derived from what the user typed, applied to transactions the lists did not cover. */
  rules: Rule[];
  /** What one person's share of a settled bill costs. */
  sharePerPerson: number;
};

export const emptyProfile = (): Profile => ({
  monthlyIncome: null,
  excluded: {},
  labels: {},
  rules: [],
  sharePerPerson: DEFAULT_SHARE_PER_PERSON,
});

export type Adjustment = {
  transaction: Transaction;
  reason: Exclusion;
  /** How much was taken out of this transaction. */
  removed: number;
  /** What stays as the user's own spending — 0 for 업무, one share for 정산. */
  retained: number;
  /** Set when a rule rather than a ticked box decided this. */
  rule?: Rule;
};

export type ProfileResult = {
  /** Transactions that count as the user's own spending, with settled bills cut to one share. */
  kept: Transaction[];
  excluded: Adjustment[];
  /** Absolute total removed from the analysis. */
  excludedTotal: number;
};

/**
 * Applies the user's labels, exclusions and rules.
 *
 * The two exclusion kinds are not the same operation:
 *
 * - **업무·출장비** is not the user's money at all, so the whole row goes.
 * - **정산받음** means they fronted a bill and were paid back by the others. What remains theirs
 *   is their own share. The group size is not in the data and the user said they do not know it,
 *   so one share is a flat estimate (`sharePerPerson`). Removing only one share instead would be
 *   badly wrong for a five-person 100,000원 dinner — it would leave 90,000원 as personal spending.
 *
 * A ticked box beats a rule, so a correction the user made by hand is never undone by a sentence
 * they typed earlier.
 */
export function applyProfile(transactions: Transaction[], profile: Profile): ProfileResult {
  const kept: Transaction[] = [];
  const excluded: Adjustment[] = [];
  let excludedTotal = 0;
  const share = Math.max(0, profile.sharePerPerson || 0);

  for (const item of transactions) {
    const label = profile.labels[item.merchant];
    const labelled = label ? { ...item, category: label } : item;

    const ticked = profile.excluded[item.merchant];
    const rule = ticked ? undefined : profile.rules.find((candidate) => matchesRule(labelled, candidate));
    const reason = ticked ?? rule?.action;

    if (!reason || labelled.kind === 'refund') {
      kept.push(labelled);
      continue;
    }

    const amount = Math.abs(labelled.amount);
    // A settled bill smaller than one share was never shared; keep it whole.
    const retained = reason === 'settled' ? Math.min(share, amount) : 0;
    const removed = amount - retained;

    if (removed <= 0) {
      kept.push(labelled);
      continue;
    }

    excludedTotal += removed;
    excluded.push({ transaction: labelled, reason, removed, retained, ...(rule ? { rule } : {}) });
    if (retained > 0) kept.push({ ...labelled, amount: retained });
  }

  return { kept, excluded, excludedTotal };
}

/**
 * Spending against pay, expressed per month.
 *
 * The ratio used to be shown as "수입 대비 N%" over whatever period the file happened to cover,
 * which reads as a monthly figure and is not one. A user with 240만원 pay and a 258만원 card bill
 * saw 19%, because the period had silently stretched to 170 days. The period bug is fixed in
 * `lib/period.ts`; this type fixes the presentation, by always naming both sides of the
 * comparison on the same monthly footing.
 */
export type IncomeView = {
  monthlyIncome: number;
  /** Net spending scaled to a 30-day month — the figure actually compared against pay. */
  monthlySpend: number;
  /** monthlySpend / monthlyIncome. */
  ratio: number;
  monthlyLeftover: number;
  /** Income across the analysed period, for showing the raw total in context. */
  incomeForPeriod: number;
  periodDays: number;
  /**
   * True whenever the monthly figure is not simply the period total.
   *
   * Set for 31 days as much as for 170: the user's confusion came from not knowing what the
   * percentage was divided by, and a screen that shows 435,900원 as the total and 421,839원 as
   * the monthly figure has to say why they differ, however small the gap.
   */
  scaled: boolean;
};

export function compareToIncome(
  netSpend: number,
  monthlyIncome: number | null,
  periodDays: number,
): IncomeView | null {
  if (monthlyIncome === null || !Number.isFinite(monthlyIncome) || monthlyIncome <= 0) return null;
  if (!Number.isFinite(periodDays) || periodDays <= 0) return null;

  const monthlySpend = Math.round(netSpend * (30 / periodDays));
  return {
    monthlyIncome,
    monthlySpend,
    ratio: monthlySpend / monthlyIncome,
    monthlyLeftover: monthlyIncome - monthlySpend,
    incomeForPeriod: Math.round(monthlyIncome * (periodDays / 30)),
    periodDays,
    scaled: periodDays !== 30,
  };
}

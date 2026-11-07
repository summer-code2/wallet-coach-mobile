import type { Analysis } from './transactions';

/**
 * A plan is one concrete behaviour change. The agents decide *what* to change; the money is
 * always computed here.
 *
 * This is the project's central rule — "계산은 코드로, 판단은 AI". A language model asked for a
 * savings figure will produce one that looks plausible and is wrong; V2 recorded a live run
 * where the model proposed "1회 103,000원 × 주 2회 → 연 1,071만원". So the model never returns
 * money: it returns a category, a cadence, a frequency and the unit cost it observed, and every
 * won figure in the UI comes out of `calculateSavings`.
 */

export type Cadence = 'week' | 'month';

export const PERIODS_PER_YEAR: Record<Cadence, number> = { week: 52, month: 12 };
export const cadenceLabel = (cadence: Cadence) => (cadence === 'week' ? '주' : '월');

export type Proposal = {
  category: string;
  /** One sentence the user can act on, e.g. "주 2회는 집에서 커피 내려 마시기". */
  action: string;
  cadence: Cadence;
  /** How many times per period the user will skip or replace this spending. */
  frequency: number;
  /** What one occurrence normally costs. */
  unitAmount: number;
  /** What the replacement costs; 0 when the spending is simply skipped. */
  replacementCost: number;
};

export type Savings = { weekly: number; monthly: number; annual: number };
export type Plan = Proposal & { savings: Savings };

export function calculateSavings(
  input: Pick<Proposal, 'unitAmount' | 'frequency' | 'replacementCost' | 'cadence'>,
): Savings {
  const perOccurrence = Math.max(0, input.unitAmount - input.replacementCost);
  const annual = Math.round(perOccurrence * input.frequency * PERIODS_PER_YEAR[input.cadence]);
  return { weekly: Math.round(annual / 52), monthly: Math.round(annual / 12), annual };
}

export const priced = (proposal: Proposal): Plan => ({ ...proposal, savings: calculateSavings(proposal) });

/**
 * Two plans priced the same, whatever either one calls itself.
 *
 * This is the comparison to make when the question is about figures — whether the reviewer's
 * checks describe the plan on screen, say. The coach is told to keep the approved numbers and
 * reword the action, so comparing the prose answers a different question than the one asked:
 * the report flagged a plan as unreviewed when only its wording had changed.
 */
export const sameFigures = (a: Proposal, b: Proposal) =>
  a.category === b.category &&
  a.cadence === b.cadence &&
  a.frequency === b.frequency &&
  a.unitAmount === b.unitAmount &&
  a.replacementCost === b.replacementCost;

/** Two plans are the same plan when every number and the action text match. */
export const samePlan = (a: Proposal, b: Proposal) => sameFigures(a, b) && a.action === b.action;

/**
 * What changed between a rejected proposal and the one offered in its place.
 *
 * Derived rather than asserted. A strategist told to "반영해서 다시 제안하세요" will happily
 * return the same plan in new words, and the only reliable way to tell a revision from a
 * paraphrase is to compare the fields. The labels are the ones the UI already uses for these
 * values, so the diff reads as plain Korean and not as a schema dump.
 */
export function planDiff(before: Proposal, after: Proposal): { label: string; from: string; to: string }[] {
  const times = (plan: Proposal) => `${cadenceLabel(plan.cadence)} ${plan.frequency}회`;
  const money = (value: number) => `${value.toLocaleString('ko-KR')}원`;

  const fields: { label: string; from: string; to: string }[] = [
    { label: '대상', from: before.category, to: after.category },
    { label: '횟수', from: times(before), to: times(after) },
    { label: '1회 금액', from: money(before.unitAmount), to: money(after.unitAmount) },
    { label: '대체 비용', from: money(before.replacementCost), to: money(after.replacementCost) },
    { label: '실천 방법', from: before.action, to: after.action },
  ];

  return fields.filter((field) => field.from !== field.to);
}

/* ------------------------------------------------------------------ */
/* Next-period comparison                                              */
/* ------------------------------------------------------------------ */

export type CategoryComparison = {
  category: string;
  before: number;
  after: number;
  /** Positive means spending went down. */
  actualReduction: number;
  plan: Plan | null;
};

/**
 * Compares two uploaded periods.
 *
 * 예상 절감액 (what the plan projected) and 실제 감소액 (what the statements show) are kept
 * strictly apart: this function only ever reports the second, from the transaction data.
 */
export function comparePeriods(before: Analysis, after: Analysis, plans: Plan[]): CategoryComparison[] {
  const categories = new Set([...before.categories, ...after.categories].map((item) => item.category));
  return [...categories]
    .map((category) => {
      const beforeAmount = before.categories.find((item) => item.category === category)?.total ?? 0;
      const afterAmount = after.categories.find((item) => item.category === category)?.total ?? 0;
      return {
        category,
        before: beforeAmount,
        after: afterAmount,
        actualReduction: beforeAmount - afterAmount,
        plan: plans.find((item) => item.category === category) ?? null,
      };
    })
    // The categories carrying a plan first, then by how much money moved.
    .sort(
      (a, b) =>
        Number(Boolean(b.plan)) - Number(Boolean(a.plan)) ||
        Math.abs(b.actualReduction) - Math.abs(a.actualReduction),
    );
}

export type PlanOutcome = 'achieved' | 'improved' | 'missed';

/** Did the observed drop reach the plan's monthly target? */
export function evaluatePlan(comparison: CategoryComparison): PlanOutcome | null {
  if (!comparison.plan) return null;
  if (comparison.actualReduction >= comparison.plan.savings.monthly) return 'achieved';
  return comparison.actualReduction > 0 ? 'improved' : 'missed';
}

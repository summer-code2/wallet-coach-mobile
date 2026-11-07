import { calculateSavings, cadenceLabel, type Cadence, type Proposal } from '../plan';
import type { Facts } from './types';

/**
 * Bounds a proposal against what the user actually did.
 *
 * A language model will happily return a unit price or a frequency with no relation to the data.
 * The 검토관 cannot catch all of it — it runs on the strategist's output but not on the coach's,
 * and it is itself a model. So the numbers are checked here, in code, on every proposal from
 * every role.
 *
 * This exists because of a real V2 run that produced "1회 103,000원 × 주 2회 → 연 1,071만원"
 * for a user whose actual average was a fraction of that.
 */

export class GroundingError extends Error {}

export const ungrounded = (detail: string) => new GroundingError(detail);

/** Observed spend and occurrence count for one category, expressed in the requested cadence. */
export function cadenceLimit(
  summary: { total: number; count: number },
  periodDays: number,
  cadence: Cadence,
): { spend: number; observedFrequency: number; maxFrequency: number; unitAmount: number } {
  const daysPerPeriod = cadence === 'week' ? 7 : 30;
  const periods = Math.max(1, periodDays / daysPerPeriod);
  const unitAmount = Math.max(1, Math.round(summary.total / Math.max(1, summary.count)));
  const spend = summary.total / periods;
  const observedFrequency = Math.max(1, Math.round(summary.count / periods));
  // Also bounded by the spend ceiling, so the prompt and the validator always agree.
  const maxFrequency = Math.max(0, Math.min(observedFrequency, Math.floor(spend / unitAmount)));
  return { spend, observedFrequency, maxFrequency, unitAmount };
}

export type ObservedFigure = {
  category: string;
  총액: number;
  건수: number;
  '1회평균': number;
  주간최대횟수: number;
  월간최대횟수: number;
  월평균지출: number;
};

/**
 * Per-category figures observed in the user's own data. Both the prompts and `assertGrounded`
 * read from this, so the model is told exactly the ceiling the validator will enforce.
 */
export function observedFigures(facts: Facts): ObservedFigure[] {
  return facts.categories.map((item) => {
    const week = cadenceLimit(item, facts.periodDays, 'week');
    const month = cadenceLimit(item, facts.periodDays, 'month');
    return {
      category: item.category,
      총액: item.total,
      건수: item.count,
      '1회평균': week.unitAmount,
      // Both cadences are offered so the model can pick the one the data supports. A
      // once-a-month charge has 주간최대횟수 0 and has to be coached monthly.
      주간최대횟수: week.maxFrequency,
      월간최대횟수: month.maxFrequency,
      월평균지출: Math.round(month.spend),
    };
  });
}

/**
 * The categories a proposal is allowed to target: observed, positive, and not protected.
 *
 * When the user has picked one, that is the only answer. Offering the full list alongside their
 * choice is how a live session ended up coaching 편의점 after the user had chosen 카페.
 */
export function targetableFigures(facts: Facts): ObservedFigure[] {
  const usable = observedFigures(facts).filter(
    (item) =>
      !facts.keep.includes(item.category) &&
      item.category !== '미분류' &&
      item.총액 > 0 &&
      (item.주간최대횟수 > 0 || item.월간최대횟수 > 0),
  );

  if (!facts.target) return usable;
  const chosen = usable.filter((item) => item.category === facts.target);
  // Falling back to the full list would silently ignore the choice; an empty list is honest and
  // makes the caller deal with "the category they picked cannot carry a plan".
  return chosen;
}

export function assertGrounded(proposal: Proposal, facts: Facts, label: string) {
  if (facts.keep.includes(proposal.category)) {
    throw ungrounded(`${label}: 지키겠다고 하신 ${proposal.category}를 줄이라고 제안했습니다`);
  }
  if (facts.target && proposal.category !== facts.target) {
    throw ungrounded(
      `${label}: 사용자가 고른 ${facts.target}가 아니라 ${proposal.category}를 제안했습니다`,
    );
  }

  const summary = facts.categories.find((item) => item.category === proposal.category);
  if (!summary) throw ungrounded(`${label}: 집계에 없는 카테고리입니다 (${proposal.category})`);
  if (summary.total <= 0) throw ungrounded(`${label}: ${proposal.category}는 순지출이 0 이하입니다`);

  const averageUnit = summary.total / Math.max(1, summary.count);

  // One occurrence cannot cost far more than their observed average for that category.
  const unitCeiling = Math.max(averageUnit * 2, averageUnit + 10_000);
  if (proposal.unitAmount > unitCeiling) {
    throw ungrounded(
      `${label}: 1회 ${Math.round(proposal.unitAmount).toLocaleString('ko-KR')}원은 실제 평균 ${Math.round(averageUnit).toLocaleString('ko-KR')}원보다 과도합니다`,
    );
  }

  if (proposal.replacementCost > proposal.unitAmount) {
    throw ungrounded(`${label}: 대체 비용이 원래 금액보다 큽니다`);
  }

  const limit = cadenceLimit(summary, facts.periodDays, proposal.cadence);
  const unit = cadenceLabel(proposal.cadence);

  // Cannot change the habit more often than it actually happens.
  if (proposal.frequency > limit.observedFrequency) {
    throw ungrounded(
      `${label}: ${unit} ${proposal.frequency}회는 실제 이용 빈도(${unit} 약 ${limit.observedFrequency}회)를 넘습니다`,
    );
  }

  // Saving cannot exceed what they actually spend on that category in the same period.
  const savings = calculateSavings(proposal);
  const saved = proposal.cadence === 'week' ? savings.weekly : savings.monthly;
  if (saved > Math.ceil(limit.spend)) {
    throw ungrounded(`${label}: ${unit} 예상 절감액이 ${proposal.category}의 ${unit} 지출을 초과합니다`);
  }
}

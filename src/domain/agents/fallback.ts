import { cadenceLabel, priced, type Cadence, type Plan, type Proposal } from '../plan';
import { won } from '../format';
import { cadenceLimit, targetableFigures } from './bounds';
import type { Entry, Facts, Report } from './types';

/**
 * The path taken when the paid model is not used: no consent, no budget, no connection, or its
 * answer failed validation.
 *
 * This output is never dressed up as an agent discussion. It is one entry, it always carries the
 * reason it was used, and the report says in its own text that no AI took part. The alternative —
 * showing a rule-based suggestion under an agent's name — would misrepresent what ran.
 */

export type FallbackResult = { entry: Entry; report: Report };

/** Picks the habit most worth changing, from the data alone. */
function pickTarget(facts: Facts): { proposal: Proposal; reason: string } | null {
  const pool = targetableFigures(facts);
  if (!pool.length) return null;

  // Rank by how often it happens, not by size: a single 67,400원 grocery run cannot be cut
  // "once a week", however large it is. `targetableFigures` has already narrowed the pool to the
  // user's choice when they made one, so this only decides among categories they left open.
  const ranked = [...pool].sort((a, b) => b.건수 - a.건수 || b.총액 - a.총액);

  for (const candidate of ranked) {
    const summary = facts.categories.find((item) => item.category === candidate.category);
    if (!summary) continue;

    // Prefer a weekly habit; fall back to a monthly one when the data cannot support weekly.
    // This is what lets a single month of statements still produce a usable plan.
    for (const cadence of ['week', 'month'] as Cadence[]) {
      const limit = cadenceLimit(summary, facts.periodDays, cadence);
      if (limit.maxFrequency < 1) continue;

      // Aim at about half the observed rate: cutting a habit to zero is not a plan people keep.
      const half = Math.max(1, Math.floor(limit.observedFrequency / 2));
      const frequency = Math.min(half, limit.maxFrequency, cadence === 'week' ? 5 : 10);

      return {
        proposal: {
          category: candidate.category,
          // Phrased as skipping, not substituting. The rule-based path cannot price a substitute,
          // so promising one here while charging 0원 for it would overstate the saving.
          action: `${candidate.category} 지출을 ${cadenceLabel(cadence)} ${frequency}회 줄이기`,
          cadence,
          frequency,
          unitAmount: limit.unitAmount,
          replacementCost: 0,
        },
        reason: `${candidate.category}가 ${facts.periodDays}일 동안 ${candidate.건수}회로 가장 자주 반복됐어요.`,
      };
    }
  }

  return null;
}

export function buildFallback(facts: Facts, reason: string): FallbackResult {
  const picked = pickTarget(facts);

  if (!picked) {
    // Either nothing is reducible, or every candidate happens too rarely to build a plan on.
    return {
      entry: {
        speaker: '코치',
        message:
          '이번 내역만으로는 줄일 만한 반복 지출을 찾지 못했어요. 지난달 파일도 함께 올리거나, 줄여보고 싶은 항목을 직접 알려주세요.',
        fallbackReason: reason,
        question: { text: '어떤 소비를 줄여보고 싶으세요?', options: facts.categories.slice(0, 4).map((item) => item.category) },
      },
      report: {
        headline: '반복되는 지출을 찾기에는 데이터가 부족해요.',
        diagnosis:
          `분석 기간이 ${facts.periodDays}일이고, 같은 카테고리에서 꾸준히 반복된 지출이 보이지 않았습니다. ` +
          '한 달치를 더 올리면 주 단위 습관까지 볼 수 있어요. 이 결론은 AI 상담 없이 규칙으로만 계산한 것입니다.',
        firstStep: '지난달 카드 이용내역을 한 건 더 내려받아 함께 올려보세요.',
      },
    };
  }

  const plan: Plan = priced(picked.proposal);

  return {
    entry: {
      speaker: '코치',
      message: `${picked.reason} ${plan.action}부터 시작해 보시면 좋겠어요.`,
      plan,
      fallbackReason: reason,
    },
    report: {
      headline: `${plan.category}가 이번 소비에서 가장 자주 반복됐어요.`,
      diagnosis:
        `${picked.reason} 1회 평균 ${won(plan.unitAmount)}이라, ${cadenceLabel(plan.cadence)} ${plan.frequency}회만 바꿔도 ` +
        `월 ${won(plan.savings.monthly)} 정도가 남습니다. ` +
        '이 제안은 AI 상담 없이 집계 규칙만으로 고른 것이라, 사정을 반영한 조정은 들어가 있지 않습니다.',
      firstStep: plan.action,
    },
  };
}

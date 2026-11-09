import { calculateSavings, cadenceLabel, type Proposal } from '../plan';
import { particle, won } from '../format';
import { cadenceLimit } from './bounds';
import { LIMITS } from './limits';
import { readsAsKeep, readsAsRefusal } from './sanitize';
import type { Entry, Facts, Review, ReviewCheck } from './types';

/**
 * Does a quote actually justify refusing this proposal?
 *
 * Existing and on-topic is not enough. A live run rejected "배달 월 2회 줄이기" by quoting the
 * user's own "배달은 줄여도 괜찮아요" — a real quote, about the right category, and the exact
 * opposite of an objection. So the quote now has to read as refusal as well.
 */
function groundsRefusal(quote: string, category: string, allCategories: string[]): boolean {
  if (quote.includes(category)) return readsAsKeep(quote, category);
  // A quote about a different category cannot speak for this one.
  if (allCategories.some((name) => name !== category && quote.includes(name))) return false;
  // Names nothing: only a plain refusal counts, and only because the reviewer said it is about
  // this proposal.
  return readsAsRefusal(quote);
}

/**
 * Does the action lean on a substitute, or does it simply skip the spending?
 *
 * "집에서 커피 내려 마시기" implies a cheaper substitute whose cost belongs in the plan.
 * "배달을 월 2회 줄이기" implies nothing of the kind, and a replacementCost of 0 is correct —
 * rejecting that for a missing substitute cost is a false objection, which a live run produced.
 */
const SUBSTITUTE_HINT =
  /대신|바꾸|바꿔|집에서|직접|해\s*먹|만들어|도시락|내려\s*마시|저렴|더\s*싼|싸게|걸어|타고|대체/;

/**
 * The reviewer's own doubt, kept only when it is anchored to something.
 *
 * This is the one judgement the code cannot make: whether a plan whose arithmetic is sound is
 * one this person will actually keep. Letting the model say so freely would reopen the failure
 * this file exists to prevent — objections invented out of nothing — so the sentence has to
 * name the category it is about or quote a figure, the same standard the coach's prose is held
 * to. A concern that clears that bar is real feedback; one that does not is discarded.
 */
function sustainabilityConcern(data: Record<string, unknown>, proposal?: Proposal): string | undefined {
  if (data.지속가능성우려 !== true || !proposal) return undefined;
  const reason = typeof data.우려근거 === 'string' ? data.우려근거.trim() : '';
  if (reason.length < 8) return undefined;
  const anchored = reason.includes(proposal.category) || /\d/.test(reason);
  return anchored ? reason.slice(0, 200) : undefined;
}

/** How many times the reviewer has already sent a plan back on judgement alone. */
const judgementRejections = (entries: Entry[]) =>
  entries.filter((entry) => entry.review?.approved === false && entry.review.concern).length;

/**
 * The verdict itself, decided in code.
 *
 * Letting the model return `approved` directly produced rejections with no basis: it would claim
 * the user had refused a category they never mentioned. Grounds 1–4 below are either verifiable
 * here, or have to be backed by a quote that actually appears in what the user said *and* is
 * about the category being proposed. A claim that fails either test is discarded, not acted on.
 *
 * Ground 5 is the exception, and the only place the model's judgement decides anything: whether
 * a sound plan is one this person will keep. It is checked for an anchor rather than for truth,
 * ranked below every verifiable fault, and allowed once.
 */
function decide(
  data: Record<string, unknown>,
  entries: Entry[],
  facts: Facts,
  proposal?: Proposal,
  concern?: string,
): { approved: boolean; ground?: string } {
  // 1. Objective: code knows exactly what the user asked to keep, and what they chose to work on.
  if (proposal && facts.keep.includes(proposal.category)) {
    return {
      approved: false,
      ground: `지키고 싶다고 하신 ${particle(proposal.category, '을를')} 줄이자는 제안이라 반려했어요.`,
    };
  }
  if (proposal && facts.target && proposal.category !== facts.target) {
    return {
      approved: false,
      ground: `고르신 ${facts.target}가 아니라 ${proposal.category} 제안이라 반려했어요.`,
    };
  }

  const saidByUser = entries
    .filter((entry) => entry.speaker === 'user')
    .map((entry) => entry.message)
    .join(' ');

  // 2. Subjective, but the quote must exist in what the user said, be about this proposal, and
  //    actually read as a refusal. All three are checked here, none is taken on the model's word.
  if (data.사용자발언과충돌 === true && proposal) {
    const quote = typeof data.인용 === 'string' ? data.인용.trim().replace(/["'“”‘’]/g, '') : '';
    const exists = quote.length >= 4 && saidByUser.includes(quote);
    const categories = facts.categories.map((item) => item.category);
    if (exists && groundsRefusal(quote, proposal.category, categories)) {
      return { approved: false, ground: `말씀하신 "${quote}"와 맞지 않아 반려했어요.` };
    }
  }

  // 3. Raised by the code, not only when the model happens to notice.
  //
  //    A live run approved "주 1회 배달 대신 집에서 요리해보세요" with replacementCost 0, which
  //    claimed 연 1,131,000원 of savings on the premise that cooking is free. The reviewer is
  //    supposed to catch that and did not — so whether the action implies a substitute is now
  //    decided here. The model's own flag is still honoured, but it is no longer required.
  //
  //    An action that merely skips the spending has no substitute to price, so 0 is correct
  //    there and no objection is raised.
  if (proposal && proposal.replacementCost === 0 && SUBSTITUTE_HINT.test(proposal.action)) {
    return {
      approved: false,
      ground: '대체 수단의 비용이 0원이라 절감액이 실제보다 크게 보여요. 대체 비용을 넣어 다시 계산해야 해요.',
    };
  }

  // 4. Verified rather than believed: the proposal already passed `assertGrounded`, so a claim
  //    that it exceeds the rollups is checked against the rollups before it is acted on.
  if (data.집계초과 === true && proposal) {
    const summary = facts.categories.find((item) => item.category === proposal.category);
    if (summary) {
      const limit = cadenceLimit(summary, facts.periodDays, proposal.cadence);
      if (proposal.frequency > limit.observedFrequency || proposal.unitAmount > limit.unitAmount * 2) {
        return {
          approved: false,
          ground: `${proposal.category}의 실제 이용 범위를 넘는 횟수·금액이라 반려했어요.`,
        };
      }
    }
  }

  // 5. The reviewer's own call, and the only ground here that code could not have reached.
  //
  //    Deliberately last: every verifiable objection outranks it, so a plan is never sent back
  //    on a hunch when there is a concrete fault to name instead. Allowed once per consultation
  //    (LIMITS.maxJudgementRejections) — past that the doubt is still recorded on the review and
  //    shown, it just stops blocking. Two agents trading opinions is not a review.
  if (concern && judgementRejections(entries) < LIMITS.maxJudgementRejections) {
    return { approved: false, ground: concern };
  }

  return { approved: true };
}

/**
 * What was examined, and against what.
 *
 * "확인했어요" was true and told the reader nothing. These four lines are computed from exactly
 * the data `decide` uses — the same rollups, the same `cadenceLimit`, the same
 * `calculateSavings` — so the explanation cannot say one thing while the badge says another.
 * Nothing here asks the model anything; it is all arithmetic the user can follow.
 */
export function buildChecks(facts: Facts, proposal?: Proposal): ReviewCheck[] {
  if (!proposal) return [];
  const summary = facts.categories.find((item) => item.category === proposal.category);
  if (!summary) {
    return [
      { label: '실제 데이터 근거', passed: false, detail: `${proposal.category} 집계를 찾지 못했어요.` },
    ];
  }

  const unit = cadenceLabel(proposal.cadence);
  const limit = cadenceLimit(summary, facts.periodDays, proposal.cadence);
  const average = Math.round(summary.total / Math.max(1, summary.count));
  const savings = calculateSavings(proposal);
  const saved = proposal.cadence === 'week' ? savings.weekly : savings.monthly;
  const spend = Math.max(1, Math.round(limit.spend));

  /* 1 — did we do what the user asked? */
  const intent: ReviewCheck = facts.target
    ? {
        label: '사용자 의사 반영',
        passed: proposal.category === facts.target,
        detail:
          proposal.category === facts.target
            ? `고르신 ${facts.target}에 대한 제안이에요.` +
              (facts.keep.length ? ` 지키겠다고 하신 ${facts.keep.join('·')}는 그대로 뒀어요.` : '')
            : `고르신 건 ${facts.target}인데 ${proposal.category} 제안이에요.`,
      }
    : facts.keep.length
      ? {
          label: '사용자 의사 반영',
          passed: !facts.keep.includes(proposal.category),
          detail: facts.keep.includes(proposal.category)
            ? `지키겠다고 하신 ${particle(proposal.category, '을를')} 줄이자는 제안이에요.`
            : `지키겠다고 하신 ${particle(facts.keep.join('·'), '은는')} 그대로 두고 ` +
              `${particle(proposal.category, '을를')} 골랐어요.`,
        }
      : {
          label: '사용자 의사 반영',
          passed: true,
          detail: `아직 고르신 항목이 없어, 집계에서 가장 자주 반복된 ${proposal.category}로 봤어요.`,
        };

  /* 2 — is the unit price something this person actually pays? */
  const ceiling = Math.max(average * 2, average + 10_000);
  const grounded: ReviewCheck = {
    label: '실제 데이터 근거',
    passed: proposal.unitAmount <= ceiling,
    detail:
      proposal.unitAmount <= ceiling
        ? `1회 ${won(proposal.unitAmount)}은 ${proposal.category} 실제 평균 ${won(average)}(${summary.count}건) 수준이에요.`
        : `1회 ${won(proposal.unitAmount)}은 실제 평균 ${won(average)}보다 과해요.`,
  };

  /* 3 — can they actually do it this often? */
  const doable: ReviewCheck = {
    label: '실행 가능성',
    passed: proposal.frequency <= limit.observedFrequency,
    detail:
      proposal.frequency <= limit.observedFrequency
        ? `${unit} ${proposal.frequency}회는 실제로 ${unit} ${limit.observedFrequency}회 쓰시는 것 중 일부예요.`
        : `${unit} ${proposal.frequency}회는 실제 이용(${unit} ${limit.observedFrequency}회)보다 잦아요.`,
  };

  /* 4 — is the money claim honest? */
  const substituteUnpriced = proposal.replacementCost === 0 && SUBSTITUTE_HINT.test(proposal.action);
  const withinSpend = saved <= Math.ceil(limit.spend);
  const share = Math.round((saved / spend) * 100);
  const honest: ReviewCheck = {
    label: '절감액 타당성',
    passed: withinSpend && !substituteUnpriced,
    detail: substituteUnpriced
      ? '더 싼 방법으로 바꾸는 제안인데 그 비용이 0원이라, 절감액이 실제보다 커 보여요.'
      : !withinSpend
        ? `${unit} ${won(saved)}은 ${proposal.category} ${unit} 지출 ${won(spend)}을 넘어요.`
        : `${unit} ${won(saved)}은 ${proposal.category} ${unit} 지출 ${won(spend)}의 ${share}%예요.` +
          (proposal.replacementCost > 0 ? ` 대체 비용 ${won(proposal.replacementCost)}을 빼고 계산했어요.` : ''),
  };

  return [intent, grounded, doable, honest];
}

export function verdict(
  data: Record<string, unknown>,
  entries: Entry[],
  facts: Facts,
  proposal?: Proposal,
): Review {
  const concern = sustainabilityConcern(data, proposal);
  const outcome = decide(data, entries, facts, proposal, concern);
  return {
    ...outcome,
    checks: buildChecks(facts, proposal),
    // Carried whether or not it decided the verdict: an approval that came with a reservation
    // should not be shown as an unqualified one.
    ...(concern ? { concern } : {}),
  };
}

/**
 * What the reviewer says out loud.
 *
 * Its own prose is deliberately not shown: gpt-4o-mini kept narrating a verdict of its own
 * ("적절하지 않습니다") right next to an 승인 badge. This sentence is written from the checks
 * that actually ran, so the words and the badge can never disagree.
 */
/**
 * Which passing check is worth saying out loud.
 *
 * Highest first. 실행 가능성 leads because it is the one a person can disagree with — "주 1회는
 * 실제로 주 3회 쓰시는 것 중 일부예요" is a claim about their life. 실제 데이터 근거 is last
 * because confirming that an average is an average is the least surprising thing the reviewer
 * does.
 */
const SPEAKABLE = ['실행 가능성', '절감액 타당성', '사용자 의사 반영', '실제 데이터 근거'] as const;

export function reviewMessage(review: Review): string {
  if (!review.approved) return review.ground ?? '제안을 다시 다듬어야 해요.';

  /*
    One check, in full — not a roll-call of all four.

    This used to return "사용자 의사 반영·실제 데이터 근거·실행 가능성·절감액 타당성까지 4가지를
    대조했고, 모두 실제 내역 범위 안이에요." Every word of it true, and it is the schema read
    aloud: four field labels and a count. The app already renders the itemised checks right
    underneath (`ReviewChecks`), so the prose was duplicating a list the user could see while
    adding nothing to it — and it made the sharpest role in the team sound like a form.

    The `detail` strings built above are already the concrete sentences this wanted to be, so
    the fix is to say one of them rather than to name all four.
  */
  for (const label of SPEAKABLE) {
    const found = review.checks.find((check) => check.label === label && check.passed);
    if (found) return found.detail;
  }

  return '확인했어요. 실제 내역 범위 안이에요.';
}

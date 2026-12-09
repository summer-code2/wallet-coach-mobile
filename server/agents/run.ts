import { cadenceLabel, planDiff, priced, samePlan, type Plan, type Proposal } from '../../src/domain/plan';
import { won } from '../../src/domain/format';
import { AiError, AiShapeError, getAiStatus, schemaInstruction } from '../ai/provider';
import { callAgent } from '../ai/agent';
import { toolInstruction } from '../ai/tools';
import { analystSchemaFor } from '../ai/schemas';
import { appendTrace } from '../ai/trace';
import { GroundingError } from '../../src/domain/agents/bounds';
import { buildFallback } from '../../src/domain/agents/fallback';
import { LIMITS } from '../../src/domain/agents/limits';
import {
  buildPayload,
  buildSystemPrompt,
  capsSentence,
  parseFinding,
  parsePlan,
  planLine,
  readOptions,
  SCHEMA_BY_ROLE,
  type OptionKind,
} from '../../src/domain/agents/roles';
import { verifyObservation } from '../../src/domain/agents/observation';
import { inventedKeep, withoutInventedKeep } from '../../src/domain/agents/quotes';
import { compareHousehold } from '../../src/domain/household';
import { invalid, InputError, sanitizeConsultRequest, text } from '../../src/domain/agents/sanitize';
import {
  agentEntries,
  countRole,
  nextSpeaker,
  questionsExhausted,
  resumeSpeaker,
  stopReason,
} from '../../src/domain/agents/router';
import { reviewMessage, verdict } from '../../src/domain/agents/verdict';
import type { Entry, Facts, Report, Role, TurnResult } from '../../src/domain/agents/types';

/**
 * Runs exactly one turn of the consultation.
 *
 * The server keeps no session: the client posts the whole blackboard and gets one entry back.
 * That makes every turn independently verifiable — a test can hand `runTurn` any blackboard and
 * assert who speaks next — and it means a reload cannot leave a half-finished consultation
 * stranded on the server.
 */

/** The last plan that survived validation, which is the one the reviewer actually saw. */
const latestPlan = (entries: Entry[]): Plan | undefined =>
  [...entries].reverse().find((entry) => entry.plan)?.plan;

/**
 * The money, written into the agent's own sentence — by code.
 *
 * The user asked for "줄였을 때 한 달 얼마, 일 년 얼마" to be part of what the coach says, not a
 * separate card below it. The model still never produces a figure: it is forbidden to, because
 * it gets them wrong. This appends the numbers `calculateSavings` already computed, so the
 * sentence reads naturally and the arithmetic stays in one place.
 */
const savingsLine = (plan: Plan, role: Role) =>
  plan.savings.annual > 0
    ? role === '코치'
      ? /*
          The closing turn says the same figures differently, because it was saying them
          identically. Both the proposal and the close get the computed sentence appended, so a
          consultation ended with the coach repeating the strategist's line word for word two
          turns later — which reads as the team having nothing to add, and was the most visible
          symptom of "에이전트들이 각자 말하는 것 같지 않다". The strategist pitches a change; the
          coach hands over a result. Same arithmetic, different job, different sentence.
        */
        `이대로면 한 달에 ${won(plan.savings.monthly)}, 일 년이면 ${won(plan.savings.annual)}이 손에 남습니다.`
      : `${cadenceLabel(plan.cadence)} ${plan.frequency}회만 바꿔도 한 달 ${won(plan.savings.monthly)}, ` +
        `1년이면 ${won(plan.savings.annual)}이 남아요.`
    : '';

/**
 * Is this sentence about *this* user, or could it have been written before reading their file?
 *
 * Prompting did not settle it. Told plainly not to, and given the exact phrases as examples, the
 * coach still returned "이 작은 변화가 큰 절약으로 이어질 수 있습니다" — advice that fits anyone,
 * from an agent that had just read a specific statement. So the standard is checked rather than
 * requested: a grounded sentence names the category it is about, or quotes a number.
 */
const isGrounded = (message: string, plan: Proposal) =>
  message.includes(plan.category) || /\d/.test(message);

/**
 * Money the model wrote into its own sentence, removed.
 *
 * Every figure the user sees comes from `calculateSavings` and is appended by `savingsLine`.
 * Every role is told in its prompt not to state amounts, and they state them anyway — observed
 * live, a strategist turn rendered as "주 1회만 바꿔도 한 달 10,400원이 남아요. 주 1회만 바꿔도
 * 한 달 10,400원, 1년이면 124,800원이 남아요.": the model's sentence and the computed one, back
 * to back. That run's figure happened to agree with the code; the next one need not, and this
 * project's rule is that the arithmetic lives in exactly one place.
 */
export const withoutMoney = (message: string) =>
  message
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !/\d[\d,.]*\s*원/.test(sentence))
    .join(' ')
    .trim();

/** A replacement written from the facts, used when the model's own sentence says nothing. */
function groundedLine(plan: Proposal, facts: Facts): string {
  const protectedPart = facts.keep.length
    ? `지키고 싶다고 하신 ${facts.keep.join('·')}는 그대로 두고, `
    : '';
  // The cadence and frequency are already in `savingsLine`, which follows this sentence.
  return `${protectedPart}${plan.action}부터 해보기로 했어요.`;
}

function fallbackTurn(facts: Facts, entries: Entry[], role: Role, reason: string, runId: string): TurnResult {
  const { entry, report } = buildFallback(facts, reason);
  appendTrace({ runId, step: agentEntries(entries).length + 1, role, event: 'fallback', reason });
  return {
    entry,
    waitingFor: 'done',
    nextRole: null,
    report,
    stopReason: reason,
    runId,
  };
}

export async function runTurn(raw: unknown): Promise<TurnResult> {
  const { facts, entries } = sanitizeConsultRequest(raw);
  const runId = crypto.randomUUID();
  const history = agentEntries(entries);
  const step = history.length + 1;

  // A finished consultation that receives more user input reopens at the strategist.
  const role = nextSpeaker(entries) ?? resumeSpeaker(entries);

  // Absolute stop. Nothing below this line may make a paid call once the ceiling is passed.
  if (history.length > LIMITS.maxAgentTurns) {
    return fallbackTurn(
      facts,
      entries,
      role,
      `상담 발언 상한 ${LIMITS.maxAgentTurns}회를 넘어 더 진행하지 않았어요.`,
      runId,
    );
  }

  if (!facts.consent) {
    return fallbackTurn(facts, entries, role, '외부 AI 전송에 동의하지 않아 규칙 기반으로 계산했어요.', runId);
  }
  if (!(await getAiStatus()).ready) {
    return fallbackTurn(facts, entries, role, 'AI 연결이나 예산 한도를 확인할 수 없어 규칙 기반으로 계산했어요.', runId);
  }

  /**
   * Is this about the category the user currently wants worked on?
   *
   * Everything the earlier roles produced is addressed to one topic, and the user is free to
   * change topic — they do it by asking about a different category after the report. What was
   * said about the old one is still true, but it is no longer an input to this turn: carrying it
   * over is what made the consultation argue with itself, pinning the coach to a 카페 plan while
   * telling it the category must be 편의점.
   */
  const onTopic = (category: string | undefined) => !facts.target || !category || category === facts.target;

  const latest = latestPlan(entries);
  /** The topic the user has moved off, when they have. Named so the next role can be told. */
  const switchedFrom = latest && !onTopic(latest.category) ? latest.category : undefined;
  const seenPlan = switchedFrom ? undefined : latest;
  // A verdict is a verdict on one proposal. Once the user has moved to another category there is
  // nothing it can be carried onto, so its concern is not put to the coach as if it still stood.
  const lastReview = switchedFrom ? undefined : [...history].reverse().find((entry) => entry.review)?.review;

  /** Each rejection paired with the plan it threw out, so neither is read without the other. */
  const rejections = history.flatMap((entry, index) => {
    if (entry.review?.approved !== false) return [];
    const subject = [...history.slice(0, index)].reverse().find((candidate) => candidate.plan)?.plan;
    return subject && onTopic(subject.category) ? [{ review: entry.review, subject }] : [];
  });

  // A rejection has to change the numbers, not just the wording. Only a rejection about the
  // current topic counts: an objection to a 카페 plan says nothing about a 편의점 one.
  const rejection = [...rejections].reverse()[0];

  /**
   * What the analyst handed over, so the strategist answers an observation rather than a vibe.
   * Dropped once the user moves to another category — an observation about 카페 cannot be the
   * stated reason for a 편의점 plan, and asking for that produced a sentence that argued both.
   */
  const finding = [...history].reverse().find((entry) => entry.finding && onTopic(entry.finding.category))?.finding;

  /** Every plan the reviewer threw out, paired with why, so the coach cannot resurrect one. */
  const rejectedPlans = rejections.map(
    ({ review, subject }) => `${planLine(subject)} (${review.ground ?? '사유 미기재'})`,
  );
  /** The analyst's second turn compares against official statistics, when there is a comparison. */
  const usesBenchmark = Boolean(
    role === '분석가' &&
      countRole(entries, '분석가') > 0 &&
      facts.householdSize &&
      compareHousehold(facts.categories, facts.periodDays, facts.householdSize).some((line) => line.key === 'meals'),
  );

  const extra = [
    role === '전략가' || role === '코치' ? capsSentence(facts) : '',

    // The user picked a category. It is not a preference to weigh against the data — it is the
    // answer. A live session offered chips, the user tapped 카페, and the strategist carried on
    // proposing 편의점 because nothing downstream was told.
    (role === '전략가' || role === '코치') && facts.target
      ? `사용자가 "${facts.target}"를 줄여보겠다고 직접 골랐습니다. category는 반드시 "${facts.target}"여야 하고, ` +
        '다른 카테고리를 제안하면 시스템이 거부합니다.'
      : '',

    /**
     * The analyst's two turns have different jobs, and saying so is what stopped the second one
     * from rewording the first. Observed live: the user answered "출근길에 마셔요" and the agent
     * came back with "평일에 카페를 찾으시는 이유가 무엇인지 더 듣고 싶습니다".
     */
    /*
      The finding's category has to be one of the user's actual categories, spelled out.
      A live gpt-5.4-mini run answered `{category: "요일별"}` — it had taken the new day-of-week
      block for a category. The schema says "카테고리별집계에 있는 것만" and that was not enough;
      naming them costs a few tokens and removes the guess.
    */
    role === '분석가' && facts.categories.length
      ? `finding.category는 반드시 다음 중 하나여야 합니다: ${facts.categories.map((item) => item.category).join(', ')}. ` +
        '"요일별", "월별추이" 같은 입력 블록 이름은 카테고리가 아닙니다.'
      : '',

    role === '분석가' && countRole(entries, '분석가') === 0
      ? '첫 발언입니다. 소비패턴에서 눈에 띄는 사실 하나를 수치와 함께 짚고, 그 패턴이 왜 생기는지 물으세요. ' +
        // Observed live: "편의점 소비를 줄이고 싶으신가요?" — the analyst picking a cut target,
        // which is the strategist's job, and a yes/no question that category chips cannot answer.
        '"무엇을 줄이고 싶은지"는 묻지 마세요. 줄일 대상은 당신이 정하지도, 지금 묻지도 않습니다. ' +
        '"예/아니요"로 끝나는 질문도 하지 마세요. ' +
        'options에는 그 질문에 그대로 답이 되는 짧은 보기를 쓰세요 ' +
        '(예: "출근길에", "야근할 때", "사람 만날 때", "그때그때 달라요"). 카테고리 이름을 보기로 쓰지 마세요.'
      : '',
    role === '분석가' && countRole(entries, '분석가') > 0
      ? '두 번째이자 마지막 발언입니다. 사용자의 답을 한 문장으로 받아 정리한 뒤, 이번에는 ' +
        '"어떤 소비부터 줄여볼까요?"를 물으세요. 앞서 물은 것을 말만 바꿔 다시 묻지 마세요. ' +
        /*
          The second turn was reprinting the first one's sentence.

          Observed live: turn 1 said "카페를 41번 쓰셨고, 24일에 걸쳐서 12일은 하루에 두 번 이상
          쓰셨어요", the user answered 출근길에, and turn 2 opened with the same clause again.
          The existing rule next door only forbade re-asking the same *question*, so the model
          obeyed it and repeated the observation instead. This turn's job is to react to the
          answer, not to re-read the file.
        */
        /*
          Say which field. The first attempt at this rule said only "앞서 말한 관찰을 다시 쓰지
          마세요", and the model complied in the wrong place: it put its reaction to the answer
          into `question` ("출근길이면 아침에 몰린 패턴이네요. 어떤 소비부터 줄여볼까요?") and
          left `message` as a verbatim reprint of turn one. A rule that does not name the field
          is a rule the model may satisfy anywhere.
        */
        'message에는 앞 발언에서 이미 말한 수치와 관찰을 다시 쓰지 마세요. ' +
        'message를 카테고리 이름과 횟수로 시작하지 마세요 — "카페를 41번 쓰셨네요"는 이미 한 말입니다. ' +
        'message는 사용자가 방금 한 답을 받는 문장이어야 합니다. ' +
        '"출근길이면 아침에 몰린 게 설명되네요"처럼 그 답이 무엇을 설명해 주는지 한 문장으로 짚으세요. ' +
        '반응은 message에 쓰고, question에는 다음 질문만 쓰세요. ' +
        'options에는 카테고리별집계에 있는 카테고리 이름만 넣으세요. ' +
        // The chip the user taps becomes `facts.target`, so the question has to be the one that
        // makes tapping a category mean "work on this".
        '사용자가 고른 보기가 그대로 이번 상담의 공략 대상이 됩니다.'
      : '',
    /* The second turn has to bring something new, and for someone who chose a household size this
       is it. The turn opens with the lookup (`firstLookup`), so the figures come from the record. */
    usesBenchmark
      ? 'household_benchmark로 조회한 공식 통계를 이번 발언에 쓰세요. ' +
        'message는 사용자의 답을 받는 한 문장과, 식사비를 평균과 비교하는 한 문장입니다. ' +
        '"배달·외식·카페를 합치면 얼마인데, 가계동향조사 1인 가구 평균은 얼마예요"처럼 무엇을 합쳤는지와 출처를 함께 말하세요. ' +
        'finding에는 이 비교를 쓰고, finding.category는 합친 카테고리 중 하나로 쓰세요.'
      : '',

    (role === '전략가' || role === '코치') && !facts.keep.length
      ? '이 사용자는 지키고 싶은 소비를 말한 적이 없습니다. "카페는 그대로 두고 싶다고 하셨으니"처럼 하지 않은 말을 사용자의 말로 옮기지 마세요.'
      : '',

    // The handoff, stated as an instruction rather than left in the transcript to be noticed.
    // Without it the strategist would open on whichever category was largest, and the analyst's
    // two turns of questioning had no bearing on what came next.
    (role === '전략가' || role === '코치') && finding
      ? `분석가가 넘긴 관찰입니다: "${finding.observation}" (${finding.category}). ` +
        'message에 이 관찰을 근거로 왜 이 행동을 고른 것인지 드러내세요.'
      : '',

    role === '전략가' && rejection
      ? `검토관이 직전 제안을 반려했습니다: "${rejection.review.ground ?? ''}" ` +
        '이 지적을 반영해 action·cadence·frequency·unitAmount·replacementCost 중 최소 하나를 반드시 다르게 바꾸세요. ' +
        '문장만 바꾸고 수치를 그대로 두면 시스템이 다시 반려합니다.'
      : '',

    // An approval that arrived with a reservation still gets answered: the coach is told to say
    // so rather than present a qualified plan as a settled one.
    role === '코치' && lastReview?.approved === true && lastReview.concern
      ? `검토관이 승인하면서도 우려를 남겼습니다: "${lastReview.concern}" diagnosis에 이 점을 한 문장으로 밝히세요.`
      : '',
    // Without this the coach reverted to a plan the reviewer had already thrown out two turns
    // earlier, and wrote a diagnosis that argued with itself.
    role === '코치' && rejectedPlans.length
      ? `검토관이 반려한 제안: ${rejectedPlans.join('; ')}. 이 지적이 해소되지 않은 제안을 그대로 다시 쓰지 마세요.`
      : '',
    // The reviewer approved one specific set of numbers. If the coach were free to change them,
    // the final plan would be the only one nobody reviewed — so it is pinned to what passed.
    role === '코치' && lastReview?.approved === true && seenPlan
      ? `검토를 통과한 제안: ${planLine(seenPlan)}. category는 "${seenPlan.category}", cadence는 "${seenPlan.cadence}", ` +
        `frequency는 ${seenPlan.frequency}, unitAmount는 ${seenPlan.unitAmount}, replacementCost는 ${seenPlan.replacementCost}로 ` +
        '그대로 쓰세요. 당신이 다듬을 것은 action 문구와 headline·diagnosis·firstStep입니다.'
      : '',
    role === '코치' && lastReview?.approved === false
      ? '검토관의 지적이 끝까지 해소되지 않았습니다. diagnosis에 그 쟁점을 숨기지 말고 한 문장으로 밝히세요.'
      : '',
    /*
      The user came back after the report. Two different things they can mean, and answering the
      wrong one is the bug this distinction fixes: asking for *another* plan for the same category
      is not the same as asking about a *different* category, and the old wording treated both as
      "propose something else" while every other instruction still pointed at the old topic.
    */
    (role === '전략가' || role === '코치') && switchedFrom
      ? `사용자가 상담 주제를 ${switchedFrom}에서 "${facts.target}"로 바꿨습니다. ` +
        `이제 ${switchedFrom} 이야기는 하지 말고, "${facts.target}"만 다루세요. ` +
        `앞선 ${switchedFrom} 제안과 검토 의견은 이 제안에 적용되지 않습니다.`
      : role === '전략가' && nextSpeaker(entries) === null
        ? '사용자가 같은 카테고리에서 다른 제안을 요청했습니다. 이전 제안과 반드시 다른 값을 제시하세요.'
        : '',
    questionsExhausted(entries) ? '질문 상한에 도달했습니다. needsUser는 반드시 false로 쓰고 질문하지 마세요.' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const payload = buildPayload(facts, entries);
  appendTrace({ runId, step, role, event: 'request', input: payload });

  /**
   * One model call and everything we make of it.
   *
   * Extracted so it can be run a second time with the validator's own complaint appended. Every
   * `throw` below is therefore a decision about whether the model can plausibly fix this if told
   * what was wrong — a plan whose frequency exceeded the observed rate, yes; a budget ceiling, no.
   */
  const attempt = async (extraText: string, repaired: boolean): Promise<TurnResult> => {
    const { data, meta, lookups } = await callAgent({
      job: role,
      system: buildSystemPrompt(
        role,
        facts,
        /* The lookups are described in the system prompt rather than the payload, because they
           are part of what this role *is* — a coach that checks before it speaks — not part of
           this particular month's data. */
        [toolInstruction(role), extraText].filter(Boolean).join(' '),
        schemaInstruction(role, SCHEMA_BY_ROLE[role]),
      ),
      user: JSON.stringify(payload),
      facts,
      ...(usesBenchmark ? { firstLookup: 'household_benchmark' } : {}),
      /* The analyst's finding category is pinned to this user's own categories, because prose
         could not hold it: see `analystSchemaFor`. */
      ...(role === '분석가'
        ? { schema: analystSchemaFor(facts.categories.map((item) => item.category)) ?? undefined }
        : {}),
    });
    appendTrace({ runId, step, role, event: 'response', output: data, meta, repaired, lookups });

    const entry: Entry = { speaker: role, message: '', meta, ...(lookups.length ? { lookups } : {}) };
    let report: Report | undefined;
    let wantsUser = false;
    /** Corrections the system had to make to this turn. Collected, because more than one can apply. */
    const notes: string[] = [];

    // Only the analyst's second question is answered with category names. Everything else — why
    // a pattern happens, whether a plan is doable — needs chips the model wrote for that question.
    const optionKind: OptionKind = role === '분석가' && countRole(entries, '분석가') > 0 ? 'category' : 'free';
    const options = readOptions(data.options, facts, optionKind);

    if (role === '분석가') {
      entry.message = text(data.message, '분석가.message');
      // Dropped rather than defaulted when malformed: a finding is treated downstream as an
      // established observation, so a made-up one is worse than none.
      const offered = Boolean(data.finding && typeof data.finding === 'object');
      const stated = parseFinding(data.finding, facts);
      if (offered && !stated) {
        throw invalid('분석가.finding: 집계에 없는 카테고리이거나 관찰 문장이 비었습니다.');
      }
      if (stated) {
        /**
         * The analyst is the one role nothing could check. Its prompt demands a figure, so a
         * model that cannot find one will produce one — and the strategist is then told to answer
         * that observation, which turns a single invented number into the stated reason for the
         * whole plan. Verified against the same rollups the agents were given.
         */
        const mismatch = verifyObservation(stated, facts, entries);
        if (mismatch) throw invalid(`분석가.finding: ${mismatch}`);
        entry.finding = stated;
      }
      entry.question = {
        text: text(data.question, '분석가.question', 300),
        ...(options ? { options } : {}),
      };
      // The analyst's question establishes what to protect, so it is always put to the user.
      wantsUser = true;
    } else if (role === '검토관') {
      const review = verdict(data, entries, facts, seenPlan);
      entry.review = review;
      entry.message = reviewMessage(review);
      wantsUser = data.needsUser === true;
    } else {
      // 전략가 and 코치 both return a plan.
      let proposal: Proposal;
      try {
        proposal = parsePlan(data, facts, role);
      } catch (cause) {
        // The coach's prose is worth keeping even when its numbers are not: falling back to the
        // plan the reviewer already approved beats discarding a complete four-role run. The
        // correction is recorded on the entry and shown, never silently applied.
        if (role === '코치' && seenPlan) {
          proposal = seenPlan;
          // Says which of the two went wrong. An earlier version blamed "집계 범위" for what was
          // actually a missing field, which is the kind of misreport this project forbids.
          notes.push(
            (cause instanceof GroundingError
              ? '코치가 제시한 수치가 실제 집계 범위를 벗어나'
              : '코치의 응답에 플랜 항목이 빠지거나 형식이 맞지 않아') +
              `(${cause instanceof Error ? cause.message : '검증 실패'}) ` +
              '검토를 통과한 전략가 제안을 그대로 유지했어요.',
          );
        } else {
          throw cause;
        }
      }

      entry.plan = priced(proposal);

      /* Asked again once; if it happens twice the sentence goes and the user is told. */
      let quoted = false;
      const honest = (value: string, label: string) => {
        const category = inventedKeep(value, facts, entries);
        if (!category) return value;
        if (!repaired) {
          throw invalid(`${label}: 사용자는 ${category}를 지키겠다고 말한 적이 없습니다. 사용자가 실제로 한 말만 인용하세요.`);
        }
        quoted = true;
        return withoutInventedKeep(value, facts, entries);
      };

      const spoken = honest(text(data.message, `${role}.message`), `${role}.message`);
      // Grounding is judged on what survives, so a sentence that was only "specific" because it
      // quoted a price it was not allowed to quote does not pass on the strength of that price.
      const stripped = withoutMoney(spoken);
      const grounded = Boolean(stripped) && isGrounded(stripped, proposal);

      // Every correction is named for what it actually was. An earlier version had one note for
      // all of them, which reported a model that priced its own plan as a model that waffled.
      if (!grounded) {
        // Replaced, and said so: a code-written sentence must never pass as the model's own.
        notes.push(
          stripped
            ? `${role}의 문장이 이 내역과 무관한 일반론이라, 시스템이 집계에 근거한 문장으로 바꿨어요.`
            : `${role}가 금액만 말해서, 시스템이 집계에 근거한 문장으로 바꿨어요. 금액은 코드가 계산합니다.`,
        );
      } else if (stripped !== spoken) {
        notes.push(`${role}가 직접 적은 금액은 지웠어요. 보여드리는 금액은 코드가 계산한 것뿐이에요.`);
      }

      entry.message = [grounded ? stripped : groundedLine(proposal, facts), savingsLine(entry.plan, role)]
        .filter(Boolean)
        .join(' ');

      if (role === '전략가') {
        wantsUser = data.needsUser === true;
        if (rejection && seenPlan) {
          // Derived, never claimed. The strategist is told to change something; whether it did
          // is settled by comparing the fields, and an empty diff is shown as an empty diff.
          const changes = planDiff(seenPlan, proposal);
          entry.revision = { ground: rejection.review.ground ?? '사유 미기재', changes };
          // A re-proposal that came back identical is not a revision; say so rather than let the
          // reviewer approve the same thing it just rejected.
          if (samePlan(proposal, seenPlan)) {
            notes.push('반려 의견을 반영했는데도 수치가 이전 제안과 같습니다. 검토관이 다시 확인합니다.');
          }
        }
      } else {
        report = {
          headline: honest(text(data.headline, '코치.headline', 160), '코치.headline') || groundedLine(proposal, facts),
          diagnosis: honest(text(data.diagnosis, '코치.diagnosis', 900), '코치.diagnosis') || groundedLine(proposal, facts),
          firstStep: text(data.firstStep, '코치.firstStep', 300),
        };
      }
      if (quoted) notes.push(`${role}가 사용자가 하지 않은 말을 인용해서 그 문장을 지웠어요.`);
    }

    if (role === '전략가' || role === '검토관') {
      if (wantsUser && typeof data.question === 'string' && data.question.trim()) {
        entry.question = {
          text: text(data.question, `${role}.question`, 300),
          ...(options ? { options } : {}),
        };
      }
    }

    /* A turn that only succeeded on the second ask is still an AI turn, but the user is told the
       first answer was rejected — the same honesty the grounding corrections get. */
    if (repaired) {
      notes.push('첫 응답이 검증을 통과하지 못해 같은 역할에 한 번 더 물어 받은 답입니다.');
    }
    if (notes.length) entry.note = notes.join(' ');

    // A role that wants the user's input but did not actually ask anything gets no pause, and a
    // role that asked once the allowance is spent has its question dropped.
    const asksUser = wantsUser && !questionsExhausted(entries) && Boolean(entry.question);
    if (!asksUser) delete entry.question;

    const after = [...entries, entry];
    const remaining = asksUser ? null : nextSpeaker(after);

    appendTrace({
      runId,
      step,
      role,
      event: 'completed',
      approved: entry.review?.approved,
      plan: entry.plan ? planLine(entry.plan) : undefined,
      note: entry.note,
      asksUser,
      nextRole: remaining,
    });

    return {
      entry,
      waitingFor: asksUser ? 'user' : remaining ? 'agent' : 'done',
      nextRole: remaining,
      ...(report ? { report } : {}),
      ...(remaining === null && !asksUser ? { stopReason: stopReason(after) } : {}),
      runId,
    };
  };

  try {
    return await attempt(extra, false);
  } catch (first) {
    const reason = message(first);

    /*
      Only ask again when being told what was wrong could plausibly change the answer. A
      connection failure, a budget ceiling or a disabled key will fail identically a second time
      and the retry would cost latency for nothing — `AiShapeError` is the narrow case where the
      model did reply and the reply was unusable.
    */
    const repairable = first instanceof InputError || first instanceof GroundingError || first instanceof AiShapeError;
    if (!repairable || LIMITS.maxRepairAttempts < 1) return giveUp(facts, entries, role, first, runId);

    appendTrace({ runId, step, role, event: 'repair', reason });
    try {
      return await attempt(`${extra} ${repairPrompt(reason)}`, true);
    } catch (second) {
      // Two tries, same complaint. The rule-based path is a correct answer, just a plainer one.
      return giveUp(facts, entries, role, second, runId, reason);
    }
  }
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * What the model is told on the second ask.
 *
 * The validator's own sentence, verbatim. Paraphrasing it would lose exactly the detail that
 * makes the retry worth making — "주 3회는 실제 이용 빈도(주 약 1회)를 넘습니다" tells the model
 * which field to move and in which direction, where "형식이 올바르지 않습니다" tells it nothing.
 */
const repairPrompt = (reason: string) =>
  `직전 응답이 시스템 검증에서 거부되었습니다: "${reason}" ` +
  '같은 형식으로 다시 답하되 이 지적을 반드시 해소하세요. 다른 부분은 그대로 두고, 문제가 된 값만 고치세요.';

/** Ends the turn on the rule-based path, naming what actually went wrong. */
function giveUp(
  facts: Facts,
  entries: Entry[],
  role: Role,
  error: unknown,
  runId: string,
  firstReason?: string,
): TurnResult {
  const detail = message(error);
  appendTrace({ runId, role, event: 'error', message: detail, firstReason });

  // Partial progress is discarded rather than presented as a complete AI consultation.
  const head =
    error instanceof AiShapeError
      ? 'AI 응답을 쓸 수 없어'
      : error instanceof AiError
        ? 'AI 호출이 실패해'
        : error instanceof GroundingError
          ? 'AI 제안이 실제 집계 범위를 벗어나'
          : error instanceof InputError
            ? 'AI 응답 검증에 실패해'
            : '상담을 이어가지 못해';

  const retried = firstReason ? ' 한 번 더 물어봤지만 같은 문제가 반복됐어요.' : '';
  return fallbackTurn(facts, entries, role, `${head} 규칙 기반으로 전환했어요.${retried} (${detail})`, runId);
}

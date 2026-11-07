import { LIMITS } from './limits';
import type { Entry, Role } from './types';

/**
 * Who speaks next, decided from what has actually been said.
 *
 *   분석가 ──▶ 전략가 ──▶ 검토관 ──승인──▶ 코치 ──▶ 끝
 *                ▲            │
 *                └───반려──────┘   (상한 LIMITS.maxRejections 회)
 *
 * The reviewer's verdict changes the route. This is the part worth getting right: V2 shipped a
 * version that recorded `approved` and then ran the next role regardless, so the reviewer was
 * theatre. Here a rejection genuinely sends the strategist back, and when the rejection
 * allowance runs out the 코치 still writes the report — carrying the unresolved objection.
 */

export const agentEntries = (entries: Entry[]) => entries.filter((entry) => entry.speaker !== 'user');

export const countRole = (entries: Entry[], role: Role) =>
  agentEntries(entries).filter((entry) => entry.speaker === role).length;

export const rejectionCount = (entries: Entry[]) =>
  agentEntries(entries).filter((entry) => entry.speaker === '검토관' && entry.review?.approved === false).length;

export const questionCount = (entries: Entry[]) =>
  agentEntries(entries).filter((entry) => entry.question).length;

/** True once no further question may be put to the user. */
export const questionsExhausted = (entries: Entry[]) => questionCount(entries) >= LIMITS.maxQuestions;

export function nextSpeaker(entries: Entry[]): Role | null {
  const history = agentEntries(entries);
  if (history.length === 0) return '분석가';
  // The absolute ceiling wins over every other rule, so no path can run forever.
  if (history.length >= LIMITS.maxAgentTurns) return null;

  const last = history[history.length - 1];

  switch (last.speaker) {
    case '분석가': {
      // The analyst gets a second turn, but only when the user actually answered the first one.
      // Without that guard it would speak twice in a row and the "conversation" would be the
      // thing the user objected to: agents talking past them.
      const answered = entries[entries.length - 1]?.speaker === 'user';
      return answered && countRole(entries, '분석가') < LIMITS.maxAnalystTurns ? '분석가' : '전략가';
    }

    case '전략가':
      return '검토관';

    case '검토관':
      if (last.review?.approved) return '코치';
      // Rejected. Send the strategist back while the allowance lasts, otherwise let the coach
      // close it out and say plainly that the objection was never resolved.
      return rejectionCount(entries) <= LIMITS.maxRejections ? '전략가' : '코치';

    case '코치':
      return null;

    default:
      return null;
  }
}

/**
 * After the report, more user input reopens the consultation at the strategist: the facts and the
 * diagnosis still hold, what the user is pushing back on is the plan.
 */
export const resumeSpeaker = (entries: Entry[]): Role =>
  agentEntries(entries).length >= LIMITS.maxAgentTurns ? '코치' : '전략가';

/** Why the consultation stopped, when it did not stop by agreement. */
export function stopReason(entries: Entry[]): string | undefined {
  const history = agentEntries(entries);
  if (history.length >= LIMITS.maxAgentTurns) {
    return `상담 발언 상한 ${LIMITS.maxAgentTurns}회에 도달해 마무리했어요.`;
  }
  const lastReview = [...history].reverse().find((entry) => entry.review);
  if (lastReview?.review?.approved === false) {
    return `검토관이 끝까지 동의하지 않은 쟁점이 있어요: ${lastReview.review.ground ?? '사유 미기재'}`;
  }
  return undefined;
}

/**
 * Who answered whom, derived from role order rather than stored.
 *
 * Each agent entry responds to the most recent entry of the role that precedes it in the flow,
 * which is exactly what the router used to pick it. Rendering this is what lets the user see
 * that the collaboration was real: the second 전략가 entry points at the 검토관 rejection above it.
 */
export type TrailStep = {
  index: number;
  speaker: Role;
  /** Index of the entry this one was responding to, or null for the opening turn. */
  respondsTo: number | null;
  /** Set when this entry exists because the previous one was rejected. */
  becauseRejected: boolean;
};

const PRECEDED_BY: Record<Role, Role | null> = {
  분석가: null,
  전략가: '분석가',
  검토관: '전략가',
  코치: '검토관',
};

export function collaborationTrail(entries: Entry[]): TrailStep[] {
  const steps: TrailStep[] = [];

  entries.forEach((entry, index) => {
    if (entry.speaker === 'user') return;
    const role = entry.speaker;

    // A re-proposal answers the rejection, not the analyst that opened the consultation.
    const previousAgents = entries
      .slice(0, index)
      .map((candidate, candidateIndex) => ({ candidate, candidateIndex }))
      .filter(({ candidate }) => candidate.speaker !== 'user');

    const rejection = [...previousAgents]
      .reverse()
      .find(({ candidate }) => candidate.review?.approved === false);
    const alreadyProposed = previousAgents.some(({ candidate }) => candidate.speaker === '전략가');
    const becauseRejected = role === '전략가' && alreadyProposed && Boolean(rejection);

    const expected = PRECEDED_BY[role];
    const target = becauseRejected
      ? (rejection?.candidateIndex ?? null)
      : ([...previousAgents].reverse().find(({ candidate }) => candidate.speaker === expected)?.candidateIndex ?? null);

    steps.push({ index, speaker: role, respondsTo: target, becauseRejected });
  });

  return steps;
}

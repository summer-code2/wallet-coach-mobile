import { useCallback, useEffect, useRef, useState } from 'react';
import { pingServer, postConsultTurn } from '@/api/client';
import { buildFallback } from '@/domain/agents/fallback';
import { sanitizeConsultRequest } from '@/domain/agents/sanitize';
import type { Entry, Facts, Report, Role, TurnResult } from '@/domain/agents/types';

/**
 * Drives the consultation one turn at a time.
 *
 * The blackboard — the whole list of turns — lives here, on the phone, and is posted in full on
 * every turn. The server keeps no session, so three things follow for free: the consultation
 * cannot be stranded half-finished on the server, the agents can only ever see what this state
 * actually contains, and every turn is independently verifiable.
 *
 * When the server says `waitingFor: 'agent'` the next turn fires on its own — the user should
 * not have to tap "다음" to watch a team work. When it says `'user'`, everything stops until
 * they answer.
 */

export type ConsultController = {
  entries: Entry[];
  waitingFor: 'user' | 'agent' | 'done' | 'idle';
  nextRole: Role | null;
  report: Report | null;
  stopReason?: string;
  busy: boolean;
  error: string;
  /** The last plan any agent put forward and the system accepted. */
  plan: Entry['plan'] | null;
  start: () => void;
  answer: (message: string) => void;
  retry: () => void;
  /** Ends with the rule-based suggestion, calculated on this device. The way out of an error. */
  settleLocally: () => void;
  reset: () => void;
};

type State = {
  entries: Entry[];
  waitingFor: ConsultController['waitingFor'];
  nextRole: Role | null;
  report: Report | null;
  stopReason?: string;
  busy: boolean;
  error: string;
};

const initial: State = {
  entries: [],
  waitingFor: 'idle',
  nextRole: null,
  report: null,
  busy: false,
  error: '',
};

export function useConsult(facts: Facts): ConsultController {
  const [state, setState] = useState<State>(initial);

  /**
   * Guards against a second request while one is in flight.
   *
   * Not a nicety: every turn here costs real money, React runs effects twice in development, and
   * on a phone a double-tap on a chip is the normal way a finger behaves. A ref rather than state
   * because the check has to be true *now*, not after the next render.
   */
  const inFlight = useRef(false);
  /**
   * Whether the opening turn has been asked for at all.
   *
   * `start` is called from an effect on the 상담 screen, and the session context hands that
   * screen a fresh object on every render, so the effect re-runs constantly. The blackboard is
   * still empty after a *failed* first turn, so a "is the board empty" check alone let the screen
   * ask again the moment the failure landed — measured in the browser, 205 requests in ten
   * seconds, each one wiping the error message before it could be read. That is what the endless
   * "첫 질문을 준비하고 있어요" was. This ref is the thing that only happens once; `reset` clears
   * it when a new consultation legitimately begins.
   */
  const started = useRef(false);
  /** The turns as the network sees them, so a request never reads a stale closure. */
  const board = useRef<Entry[]>([]);
  /* Held in a ref so editing the profile mid-consultation does not rebuild `take` and retrigger
     the auto-advance effect — which would fire a paid call on every keystroke in the income box.

     Assigned during render rather than in an effect. This hook runs inside the session provider,
     and the screen that calls `start()` is a child of it; React runs child effects first, so an
     effect here would still hold the previous facts at the moment a child acts on the new ones.
     That is not theoretical — flipping the AI consent and starting the consultation happen in
     one commit, and with an effect the opening turn went out with `consent: false` and the whole
     debate degraded to the rule-based path. */
  const latestFacts = useRef(facts);
  latestFacts.current = facts;

  /**
   * The rule-based suggestion, without the server.
   *
   * It used to be fetched, which made the plain answer depend on the one thing that had failed: a
   * visitor to the public site without an invite code, or anyone with the server down, got "다시
   * 시도" and nothing else. It also sent the totals of someone who had declined to send them. The
   * calculation is pure code, so it runs here, through the same sanitizer the server uses so that
   * what the user said to keep or to work on still counts.
   */
  const settle = useCallback((entries: Entry[], reason: string) => {
    try {
      const { entry, report } = buildFallback(sanitizeConsultRequest({ facts: latestFacts.current, entries }).facts, reason);
      const next = [...entries, entry];
      board.current = next;
      setState({ entries: next, waitingFor: 'done', nextRole: null, report, stopReason: reason, busy: false, error: '' });
    } catch {
      setState((current) => ({ ...current, busy: false, waitingFor: 'user', error: '제안을 계산할 내역이 부족해요.' }));
    }
  }, []);

  const settleLocally = useCallback(() => {
    if (!inFlight.current) settle(board.current, 'AI 상담을 쓸 수 없어 이 기기에서 규칙으로 계산했어요.');
  }, [settle]);

  const take = useCallback(async (appended: Entry[]) => {
    if (inFlight.current) return;
    if (!latestFacts.current.consent) {
      settle([...board.current, ...appended], '외부 AI 전송에 동의하지 않아 이 기기에서 규칙으로 계산했어요.');
      return;
    }
    inFlight.current = true;

    const entries = [...board.current, ...appended];
    board.current = entries;
    setState((current) => ({ ...current, entries, busy: true, error: '' }));

    try {
      /* Before the first turn only: is the server even reachable? A model turn is allowed tens of
         seconds, but an unreachable host should not spend that budget before saying so. */
      if (entries.length === 0) await pingServer();
      const payload = await postConsultTurn<TurnResult>({ facts: latestFacts.current, entries });
      const next = [...entries, payload.entry];
      board.current = next;

      setState((current) => ({
        ...current,
        entries: next,
        waitingFor: payload.waitingFor,
        nextRole: payload.nextRole ?? null,
        report: payload.report ?? current.report,
        stopReason: payload.stopReason,
        busy: false,
      }));
    } catch (error) {
      setState((current) => ({
        ...current,
        busy: false,
        // Not marked done: the user can retry without losing the conversation so far.
        waitingFor: 'user',
        error: error instanceof Error ? error.message : '상담을 진행하지 못했습니다.',
      }));
    } finally {
      inFlight.current = false;
    }
  }, [settle]);

  const start = useCallback(() => {
    if (started.current || inFlight.current || board.current.length > 0) return;
    started.current = true;
    void take([]);
  }, [take]);

  const answer = useCallback(
    (message: string) => {
      const trimmed = message.trim();
      if (!trimmed) return;
      void take([{ speaker: 'user', message: trimmed }]);
    },
    [take],
  );

  /** The user asking again, by hand. Unlike `start` this is allowed to repeat — they tapped it. */
  const retry = useCallback(() => void take([]), [take]);

  const reset = useCallback(() => {
    // A request already in flight is left to settle; its result is dropped, because the next
    // consultation starts from an empty blackboard either way.
    board.current = [];
    started.current = false;
    setState(initial);
  }, []);

  // Let the agents hand off to each other without the user tapping through.
  useEffect(() => {
    if (state.waitingFor === 'agent' && !state.busy && !inFlight.current) void take([]);
  }, [state.waitingFor, state.busy, take]);

  const plan = [...state.entries].reverse().find((entry) => entry.plan)?.plan ?? null;

  return { ...state, plan, start, answer, retry, settleLocally, reset };
}

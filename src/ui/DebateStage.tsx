import { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import { Num, Txt } from '@/ui/Text';
import { AgentFace } from '@/ui/AgentFace';
import { LIMITS } from '@/domain/agents/limits';
import { agentEntries, countRole, questionCount, rejectionCount } from '@/domain/agents/router';
import { type Entry, type Role } from '@/domain/agents/types';
import { color, radius, space } from '@/theme/tokens';

/**
 * The debate, as a thing you can watch.
 *
 * Four agents genuinely argue in this app — the reviewer can send a proposal back, and the
 * strategist's numbers change because of it — and until now none of that was visible. The turns
 * arrived as a flat chat thread, and the only place that said who answered whom was a sheet
 * behind 진행 자세히, which is where information goes to not be read. A user watching a blank
 * wait has no way to tell a four-role collaboration from one model with four name tags.
 *
 * So the state of the debate is the top of the screen, not a detail inside it:
 *
 *  - **Five seats, and one of them is the user's.** 나 sits between 분석가 and 전략가 because
 *    that is where the flow actually puts them: the analyst asks, the user answers, and the
 *    strategist proposes against that answer. A seat in the row is the difference between
 *    watching a debate and being in one — a chat bubble on the right of a transcript is not.
 *  - **Every state is counted, never asserted.** 완료 means that role has turns in the
 *    blackboard; 반려 2 means the reviewer rejected twice. Nothing here is a label we decided to
 *    print, which is what makes it evidence rather than chrome.
 *  - **The narration says what is happening right now**, including the one thing a progress bar
 *    can never say: that an objection was raised and the proposal is being rewritten because
 *    of it.
 */

type Seat = Role | 'user';

/** Flow order, with the user in the slot the router actually hands them. */
const SEATS: Seat[] = ['분석가', 'user', '전략가', '검토관', '코치'];

const SEAT_LABEL: Record<Seat, string> = {
  분석가: '분석가',
  user: '나',
  전략가: '전략가',
  검토관: '검토관',
  코치: '코치',
};

const INITIAL: Record<Seat, string> = { 분석가: '분', user: '나', 전략가: '전', 검토관: '검', 코치: '코' };

type SeatState = 'done' | 'speaking' | 'waiting';

const seatSkin = (seat: Seat) =>
  seat === 'user' ? { fg: color.brand, bg: color.brandSoft } : color.role[seat];

export type DebateView = {
  entries: Entry[];
  /** The role about to speak, when one is. */
  active: Role | null;
  waitingFor: 'idle' | 'agent' | 'user' | 'done';
  busy: boolean;
  /**
   * A turn that failed.
   *
   * The controller parks a failure on `waitingFor: 'user'` so the conversation can be retried
   * without being thrown away — correct, but it meant the stage announced 내 차례예요 over the
   * top of an error notice saying the opposite. The stage has to be told, because "the user may
   * act now" and "the user is being asked something" are not the same state.
   */
  failed?: boolean;
};

function seatState({ entries, active, waitingFor, busy, failed }: DebateView, seat: Seat): SeatState {
  if (seat === 'user') {
    if (waitingFor === 'user' && !busy && !failed) return 'speaking';
    return entries.some((entry) => entry.speaker === 'user') ? 'done' : 'waiting';
  }
  if (busy && active === seat) return 'speaking';
  return countRole(entries, seat) > 0 ? 'done' : 'waiting';
}

/**
 * How far the debate has got, as a proposal count rather than a percentage.
 *
 * A percentage would be a lie: the consultation ends when the reviewer approves or a limit is
 * reached, and neither is known in advance. The number of proposals on the table is a fact.
 */
const proposalRound = (entries: Entry[]) => Math.max(1, countRole(entries, '전략가'));

/** What is happening, in one line, derived from the turns themselves. */
function narrate(view: DebateView): { lead: string; detail?: string } {
  const { entries, active, waitingFor, busy, failed } = view;
  const agents = agentEntries(entries);
  const last = agents.at(-1);

  if (failed && !busy) return { lead: '토론이 멈췄어요', detail: '아래에서 다시 시도할 수 있어요' };

  if (waitingFor === 'done') return { lead: '결론이 나왔어요' };

  if (waitingFor === 'user' && !busy) {
    return {
      lead: '내 차례예요',
      detail: last ? `${last.speaker}의 질문에 답하면 토론이 이어집니다` : undefined,
    };
  }

  if (!busy && agents.length === 0) return { lead: '토론을 준비하고 있어요' };

  /* The one state a spinner cannot express: a proposal was sent back, and what is being written
     now exists because of the objection. Read off the previous turn, so it cannot claim a
     rejection that did not happen. */
  if (busy && active === '전략가' && last?.review?.approved === false) {
    return { lead: '전략가가 다시 제안하고 있어요', detail: `검토관 반려 · ${last.review.ground ?? '제안 수정 중'}` };
  }

  if (busy && active) {
    /* Each role is described by what it is doing *to the data*, because that is now literally
       what happens: the turn opens by querying this month, not by composing a sentence. */
    const job: Record<Role, string> = {
      분석가: '내역을 뒤져보는 중',
      전략가: '줄일 행동을 숫자로 짜는 중',
      검토관: '제안을 내역과 대조하는 중',
      코치: '최종 계획을 정리하는 중',
    };
    return { lead: `${active}가 살펴보고 있어요`, detail: job[active] };
  }

  return { lead: '토론 중이에요' };
}

export function DebateStage(view: DebateView) {
  const { entries } = view;
  const { lead, detail } = narrate(view);
  const states = SEATS.map((seat) => ({ seat, state: seatState(view, seat) }));
  const lastDone = states.reduce((found, item, index) => (item.state !== 'waiting' ? index : found), -1);

  return (
    <View style={{ backgroundColor: color.surface, borderRadius: radius.lg, padding: space.lg, gap: space.base }}>
      {/* The rail. One row, no scrolling: five seats have to fit a 390pt screen because a seat
          you have to scroll to is not a seat you can see the state of. */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        {states.map(({ seat, state }, index) => (
          <View key={seat} style={{ flex: 1, alignItems: 'center' }}>
            <View style={{ width: '100%', alignItems: 'center', justifyContent: 'center' }}>
              {/* Connectors are drawn behind the seat and only on the sides that have a
                  neighbour, so the row does not end in a line pointing at nothing. */}
              {index > 0 ? <Connector side="left" filled={index <= lastDone} /> : null}
              {index < states.length - 1 ? <Connector side="right" filled={index < lastDone} /> : null}
              <SeatMark seat={seat} state={state} />
            </View>

            <Txt
              variant="micro"
              tone={state === 'waiting' ? 'faint' : 'ink'}
              center
              numberOfLines={1}
              style={{ marginTop: space.sm }}
            >
              {SEAT_LABEL[seat]}
            </Txt>
          </View>
        ))}
      </View>

      <View style={{ height: 1, backgroundColor: color.sunken }} />

      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Txt variant="bodyStrong" style={{ flexShrink: 1 }} accessibilityLiveRegion="polite">
            {lead}
          </Txt>
          {view.busy ? <SpeakingDots role={view.active} /> : null}
        </View>
        {detail ? (
          <Txt variant="caption" tone="muted">
            {detail}
          </Txt>
        ) : null}
      </View>

      {/* Counted facts about this debate, kept to one line. These are the ceilings the router
          actually enforces, so a user who wonders whether this can go on forever has an answer
          without opening anything. */}
      <View style={{ flexDirection: 'row', gap: space.lg, flexWrap: 'wrap' }}>
        <Stat label="제안" value={`${proposalRound(entries)}차`} />
        <Stat label="반려" value={`${rejectionCount(entries)}회`} tone={rejectionCount(entries) > 0 ? 'clay' : 'muted'} />
        {/* The question budget, not an answer count: `questionCount` counts questions the agents
            have put to the user, which is the thing `LIMITS.maxQuestions` actually caps. */}
        <Stat label="질문" value={`${questionCount(entries)}/${LIMITS.maxQuestions}`} />
      </View>
    </View>
  );
}

function Connector({ side, filled }: { side: 'left' | 'right'; filled: boolean }) {
  return (
    <View
      style={{
        position: 'absolute',
        top: 17,
        height: 2,
        left: side === 'left' ? 0 : '50%',
        right: side === 'left' ? '50%' : 0,
        backgroundColor: filled ? color.brandEdge : color.sunken,
      }}
    />
  );
}

function SeatMark({ seat, state }: { seat: Seat; state: SeatState }) {
  const skin = seatSkin(seat);
  const speaking = state === 'speaking';

  /* A ring that breathes while a seat holds the floor. It is the only animation on the screen,
     and it is carrying information — which seat you are waiting on — rather than decorating. */
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!speaking) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 900, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [speaking, pulse]);

  return (
    <View style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
      {speaking ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            width: 36,
            height: 36,
            borderRadius: radius.pill,
            borderWidth: 2,
            borderColor: skin.fg,
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0.2] }),
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.28] }) }],
          }}
        />
      ) : null}

      <View
        style={{
          width: 30,
          height: 30,
          borderRadius: radius.pill,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: state === 'waiting' ? color.sunken : skin.bg,
          borderWidth: speaking ? 1.5 : 0,
          borderColor: skin.fg,
          /* A seat that has not spoken is dimmed rather than blanked: the face is how you tell
             which coach is coming up, and hiding it until they speak makes the rail a row of
             identical grey discs. */
          opacity: state === 'waiting' ? 0.45 : 1,
          overflow: 'hidden',
        }}
      >
        {seat === 'user' ? (
          <Txt variant="label" style={{ color: state === 'waiting' ? color.inkFaint : skin.fg }}>
            {INITIAL[seat]}
          </Txt>
        ) : (
          <AgentFace role={seat} size={30} />
        )}
      </View>
    </View>
  );
}

function Stat({ label, value, tone = 'muted' }: { label: string; value: string; tone?: 'muted' | 'clay' }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.xs }}>
      <Txt variant="micro" tone="faint">
        {label}
      </Txt>
      <Num variant="label" tone={tone === 'clay' ? 'clay' : 'ink'}>
        {value}
      </Num>
    </View>
  );
}

/**
 * Three dots in the speaker's own colour.
 *
 * Replaces "분석가가 생각하고 있어요…" as the wait state. The sentence was fine the first time
 * and tiresome by the fourth turn; the dots say the same thing without taking a line, and the
 * colour says who without repeating the name that is already above them.
 */
export function SpeakingDots({ role }: { role: Role | null }) {
  const tint = role ? color.role[role].fg : color.inkFaint;

  /* One value per dot, staggered, rather than one shared clock the dots interpolate windows out
     of. The shared-clock version needed an inputRange per dot and the last dot's range ended on
     a repeated stop, which is not strictly increasing — Animated rejects that, and on web it
     took the renderer down with it rather than warning. Three plain loops cannot express an
     invalid range at all. */
  const beats = useRef([new Animated.Value(0.25), new Animated.Value(0.25), new Animated.Value(0.25)]).current;

  useEffect(() => {
    const loops = beats.map((value, index) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(index * 160),
          Animated.timing(value, { toValue: 1, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(value, { toValue: 0.25, duration: 320, easing: Easing.in(Easing.quad), useNativeDriver: true }),
          Animated.delay((2 - index) * 160),
        ]),
      ),
    );
    loops.forEach((loop) => loop.start());
    return () => loops.forEach((loop) => loop.stop());
  }, [beats]);

  return (
    <View
      accessible
      accessibilityLabel={role ? `${role}가 말하는 중` : '진행 중'}
      style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}
    >
      {beats.map((value, index) => (
        <Animated.View
          key={index}
          style={{ width: 5, height: 5, borderRadius: radius.pill, backgroundColor: tint, opacity: value }}
        />
      ))}
    </View>
  );
}

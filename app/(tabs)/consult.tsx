import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Button, LinkButton } from '@/ui/Button';
import { Chip, ChipRow } from '@/ui/Chip';
import { Disclosure } from '@/ui/Disclosure';
import { Field } from '@/ui/Field';
import { Pair, Tag } from '@/ui/Figure';
import { Notice } from '@/ui/Notice';
import { KeyboardScreen, Screen, type ScrollHandle } from '@/ui/Screen';
import { Num, Txt } from '@/ui/Text';
import { TopBar } from '@/ui/TopBar';
import { AgentAvatar } from '@/ui/AgentMark';
import { won } from '@/domain/format';
import type { Transaction } from '@/domain/transactions';
import { DebateStage, SpeakingDots } from '@/ui/DebateStage';
import { PlanCard, ReviewChecks } from '@/ui/PlanCard';
import { ProgressSheet } from '@/ui/ProgressSheet';
import { samePlan } from '@/domain/plan';
import { collaborationTrail } from '@/domain/agents/router';
import type { Entry, Role } from '@/domain/agents/types';
import { useSession } from '@/state/session';
import { color, GUTTER, radius, space } from '@/theme/tokens';

/**
 * 상담 — the screen this rebuild is organised around.
 *
 * It was a chat transcript. A chat transcript is the wrong shape for this, because what is
 * happening is not a conversation with one assistant: four specialists are arguing about the
 * user's money, one of them can veto another, and the user is a participant with standing — the
 * category they refuse to give up is binding on the strategist. None of that survived being
 * rendered as left-and-right bubbles.
 *
 * So the debate is the screen now. `DebateStage` sits pinned above the thread with the user in
 * one of its five seats, and each turn below it says who it answers before it says anything
 * else. The relationship is read from `collaborationTrail`, which derives it from role order in
 * the blackboard — so a turn cannot claim to answer a rejection that never happened.
 *
 * Detail is one tap down, not deleted. The reviewer's figures, the transcript mechanics and the
 * termination ceilings are all still reachable; what changed is that a user who just wants to be
 * coached is no longer reading them to find the question they were asked.
 *
 * What is never hidden: a rejection, a system correction, and the fact that a turn came from
 * rules rather than from a model. Those change what the advice is worth.
 */
export default function ConsultRoute() {
  const { consult, summary, inPeriod, consent, setConsent, ai } = useSession();
  const [draft, setDraft] = useState('');
  const [progressOpen, setProgressOpen] = useState(false);
  const scroller = useRef<ScrollHandle | null>(null);

  /**
   * Follow the debate, rather than racing to the bottom of it.
   *
   * This used to `scrollToEnd` on every change. When the analyst opened with an observation and
   * a question, the answer card rendered under it and the scroll jumped straight past the
   * observation to the input — so the first thing anyone saw was 내 차례, and the turn that
   * explained *why* they were being asked had scrolled off the top unseen. The complaint was
   * exactly that: "코치와 상담 들어가면 바로 내차례 화면부터 보이는데 그게 아니고 순차적으로
   * 분석가 내용이 보여야돼."
   *
   * So: while coaches are speaking, keep following the newest turn; the moment it becomes the
   * user's move, stop moving. They are already looking at the thing they need to read, and the
   * answer card is one short scroll below it.
   */
  const myTurnPending = consult.waitingFor === 'user' && !consult.busy;
  useEffect(() => {
    if (myTurnPending) return;
    const timer = setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 90);
    return () => clearTimeout(timer);
  }, [consult.entries.length, consult.busy, myTurnPending]);

  /**
   * Nothing starts until the question of consent is settled.
   *
   * It used to start on arrival regardless. Without consent the server has no model to call, so
   * the whole consultation collapsed to a single rule-based coach turn — correct, honestly
   * labelled, and indistinguishable to the user from the four-role debate simply not working.
   * That is what "네 명의 에이전트들이 하나씩 얘기하는 기능이 빠진 것 같아" was: not a missing
   * feature, a screen that quietly delivered the lesser version of itself.
   *
   * So the choice is made here, in front of the thing it decides, and `armed` is what the user
   * tapping either button sets.
   */
  const [armed, setArmed] = useState(consent);

  useEffect(() => {
    if (!armed) return;
    /* Depends on the function, not on the controller object: the session context rebuilds that
       object on every render, and depending on it ran this effect — and the opening request —
       over and over. */
    consult.start();
  }, [armed, consult.start]);

  /* Who answered whom, derived once per turn rather than re-walked inside every card. */
  const answers = useMemo(() => {
    const map = new Map<number, { speaker: Role; becauseRejected: boolean }>();
    collaborationTrail(consult.entries).forEach((step) => {
      if (step.respondsTo === null) return;
      const target = consult.entries[step.respondsTo];
      if (!target || target.speaker === 'user') return;
      map.set(step.index, { speaker: target.speaker, becauseRejected: step.becauseRejected });
    });
    return map;
  }, [consult.entries]);

  const lastAgent = [...consult.entries].reverse().find((entry) => entry.speaker !== 'user');
  const question = consult.waitingFor === 'user' ? lastAgent?.question : undefined;
  /* A failed turn also parks on waitingFor 'user'. Retry is the move there, and it lives on
     the error notice — offering a 내 차례 card beside it invites an answer to a question
     that was never asked. */
  const myTurn = consult.waitingFor === 'user' && !consult.busy && !consult.error;
  const finished = consult.waitingFor === 'done' && !consult.busy;

  const send = (message: string) => {
    setDraft('');
    consult.answer(message);
  };

  return (
    <KeyboardScreen>
      <TopBar
        title="코치와 상담"
        onBack={() => router.back()}
        meta={summary?.period ? summary.period.from + ' ~ ' + summary.period.to : undefined}
        right={<LinkButton label="자세히" onPress={() => setProgressOpen(true)} />}
      />

      {/* Pinned, not scrolled. The whole point is that the state of the debate is visible while
          you read the turn that produced it. */}
      <View style={{ paddingHorizontal: GUTTER, paddingBottom: space.md }}>
        <DebateStage
          entries={consult.entries}
          active={consult.busy ? consult.nextRole : null}
          waitingFor={consult.waitingFor}
          busy={consult.busy}
          failed={Boolean(consult.error)}
        />
      </View>

      <Screen
        onScrollRef={(node) => {
          scroller.current = node;
        }}
        action={finished ? <Button label="진단 리포트 보기" full onPress={() => router.push('/report')} /> : undefined}
      >
        {!armed ? (
          <ConsentGate
            ready={Boolean(ai?.ready)}
            onAgree={() => {
              setConsent(true);
              setArmed(true);
            }}
            onDecline={() => setArmed(true)}
          />
        ) : null}

        {consult.entries.map((entry, index) =>
          entry.speaker === 'user' ? (
            <UserTurn key={index} message={entry.message} />
          ) : (
            <AgentTurn
              key={index}
              entry={entry}
              role={entry.speaker as Role}
              answering={answers.get(index)}
              rows={inPeriod}
              /* The coach is pinned to the plan the reviewer approved, so its card would be a
                 byte-for-byte repeat of the one two turns above. Say so in a line instead; the
                 full card belongs in the report, once. */
              repeatsPlan={(() => {
                const earlier = consult.entries
                  .slice(0, index)
                  .reverse()
                  .find((item) => item.plan)?.plan;
                return Boolean(entry.plan && earlier && samePlan(entry.plan, earlier));
              })()}
            />
          ),
        )}

        {consult.busy ? <Thinking role={consult.nextRole} /> : null}

        {consult.error ? (
          <Notice
            tone="alert"
            title="토론을 이어가지 못했어요"
            detail={consult.error}
            action={
              <View style={{ gap: space.sm }}>
                <Button label="AI 없이 계산한 제안 보기" onPress={consult.settleLocally} />
                <Button label="다시 시도" kind="secondary" onPress={consult.retry} />
              </View>
            }
          />
        ) : null}

        {myTurn ? (
          <MyTurn
            question={question}
            draft={draft}
            onDraft={setDraft}
            onSend={send}
            /* After the report the user is not answering a question — they are reopening the
               debate, which restarts at 전략가. Different act, different label. */
            reopen={false}
          />
        ) : null}

        {finished ? (
          <View style={{ gap: space.md }}>
            {/* The rule-based path already prints its reason under the turn that used it;
                repeating it verbatim here read as two different problems rather than one. */}
            {consult.stopReason && consult.stopReason !== lastAgent?.fallbackReason ? (
              <Notice tone="alert" title="짚어둘 점" detail={consult.stopReason} />
            ) : null}

            <MyTurn question={undefined} draft={draft} onDraft={setDraft} onSend={send} reopen />
          </View>
        ) : null}

        <ProgressSheet
          open={progressOpen}
          onClose={() => setProgressOpen(false)}
          entries={consult.entries}
          active={consult.busy ? consult.nextRole : null}
          waitingFor={consult.waitingFor}
        />
      </Screen>
    </KeyboardScreen>
  );
}

/**
 * The one question that has to be answered before four coaches can argue.
 *
 * Phrased as what happens rather than as a permission: "네 명이 토론하려면" is the reason the
 * switch exists, and a consent notice that leads with the legal shape of the thing is a consent
 * notice nobody reads. Declining is a real option and says plainly what it gets you, because a
 * decline dressed as a dead end is a decline nobody trusts.
 */
function ConsentGate({
  ready,
  onAgree,
  onDecline,
}: {
  ready: boolean;
  onAgree: () => void;
  onDecline: () => void;
}) {
  return (
    <View
      style={{
        backgroundColor: color.surface,
        borderRadius: radius.lg,
        borderWidth: 1.5,
        borderColor: color.brandEdge,
        padding: space.lg,
        gap: space.base,
      }}
    >
      <View style={{ gap: space.xs }}>
        <Txt variant="title">네 명이 토론하려면{'\n'}동의가 필요해요</Txt>
        <Txt variant="body" tone="muted">
          분석가·전략가·검토관·코치가 차례로 이야기하려면 이 기간의 집계를 상담 서버로 보내야 합니다.
        </Txt>
      </View>

      <View style={{ backgroundColor: color.sunken, borderRadius: radius.md, padding: space.base, gap: space.sm }}>
        <Pair yes="카테고리 이름 · 합계 · 횟수 · 요일 분포" no="가맹점 이름 · 개별 거래 · 카드번호 · 날짜별 내역" />
      </View>

      {/* "서버 설정이나 예산 한도를 확인해 주세요" was an instruction to the operator, printed
          to the user. They have no server and no budget; what they have is a choice between
          waiting and taking the simple version. */}
      {!ready ? (
        <Notice
          tone="alert"
          title="지금은 토론을 시작할 수 없어요"
          detail="잠시 뒤 다시 시도하시거나, 아래에서 간단한 제안만 받아보세요."
        />
      ) : null}

      <View style={{ gap: space.sm }}>
        <Button label="동의하고 토론 시작" full disabled={!ready} onPress={onAgree} />
        <Button label="동의 없이 간단한 제안만 받기" kind="secondary" full onPress={onDecline} />
        <Txt variant="caption" tone="faint">
          동의하지 않으면 토론 없이 이 폰에서 계산한 제안 하나만 나옵니다.
        </Txt>
      </View>
    </View>
  );
}

/**
 * The user's seat, as a turn rather than as a form at the bottom of the page.
 *
 * It carries the same avatar-and-name header every agent turn carries, in the brand colour, so
 * the thread reads as five participants instead of four plus an input box. When it is the user's
 * move the card is the loudest thing below the stage — which is the one moment the screen should
 * be asking for something rather than showing something.
 */
function MyTurn({
  question,
  draft,
  onDraft,
  onSend,
  reopen,
}: {
  question?: { text: string; options?: string[] };
  draft: string;
  onDraft: (value: string) => void;
  onSend: (message: string) => void;
  reopen: boolean;
}) {
  return (
    <View
      style={{
        backgroundColor: color.surface,
        borderRadius: radius.lg,
        borderWidth: 1.5,
        borderColor: color.brandEdge,
        padding: space.lg,
        gap: space.md,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <View
          style={{
            width: 26,
            height: 26,
            borderRadius: radius.pill,
            backgroundColor: color.brandSoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Txt variant="label" tone="brand">
            나
          </Txt>
        </View>
        <Txt variant="label" tone="brand">
          내 차례
        </Txt>
      </View>

      {question ? <Txt variant="read" style={{ fontWeight: '600' }}>{question.text}</Txt> : null}

      {question?.options?.length ? (
        <ChipRow>
          {question.options.map((option) => (
            <Chip key={option} label={option} onPress={() => onSend(option)} />
          ))}
        </ChipRow>
      ) : null}

      <Field
        label={reopen ? '다른 제안을 받고 싶으면' : question?.options?.length ? '보기에 없다면' : undefined}
        value={draft}
        onChangeText={onDraft}
        onSubmit={() => onSend(draft)}
        placeholder={reopen ? '예: 편의점은 어떻게 줄일까요?' : '예: 출근길에 마셔요'}
        maxLength={400}
      />

      <Button
        label={reopen ? '다시 토론하기' : '보내기'}
        kind={reopen ? 'secondary' : 'primary'}
        full
        disabled={!draft.trim()}
        onPress={() => onSend(draft)}
      />
    </View>
  );
}

function UserTurn({ message }: { message: string }) {
  return (
    <View style={{ alignItems: 'flex-end' }}>
      <View
        style={{
          maxWidth: '86%',
          backgroundColor: color.brand,
          borderRadius: radius.lg,
          borderBottomRightRadius: radius.sm,
          paddingHorizontal: space.base,
          paddingVertical: space.md,
        }}
      >
        <Txt variant="read" tone="onDark">
          {message}
        </Txt>
      </View>
    </View>
  );
}

function AgentTurn({
  entry,
  role,
  answering,
  rows,
  repeatsPlan,
}: {
  entry: Entry;
  role: Role;
  answering?: { speaker: Role; becauseRejected: boolean };
  /** This month's transactions, from the phone. Never sent anywhere; see `Receipts`. */
  rows: Transaction[];
  repeatsPlan: boolean;
}) {
  const skin = color.role[role];

  return (
    /*
      A conversation, laid out like one.

      The turn used to be a full-width block with a coloured rule down its left edge, stacked
      under the user's blue bubble — a document interleaved with a chat, which reads as neither.
      The debate is the thing people are here to watch, so it gets the shape a debate has on a
      phone: the speaker beside what they said, their answer indented under their own name, and
      the reader's replies across the aisle. The role colour moves to the avatar and the name,
      where it identifies a speaker instead of decorating a container.
    */
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.sm }}>
      <AgentAvatar role={role} size={32} />
      <View style={{ flex: 1, minWidth: 0, gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
        <Txt variant="label" style={{ color: skin.fg }}>
          {role}
        </Txt>

        {/* Who this turn is answering. The line that makes the thread a debate rather than four
            monologues — and it is derived from the blackboard, not written by a model. */}
        {answering ? (
          <Txt variant="micro" tone="faint">
            {answering.becauseRejected ? `↩ ${answering.speaker} 반려에 답함` : `← ${answering.speaker}`}
          </Txt>
        ) : null}

        {entry.review ? (
          entry.review.approved ? (
            <Tag text="승인" tone="pine" glyph="✓" />
          ) : (
            <Tag text="반려" tone="clay" glyph="↩" />
          )
        ) : null}
        {/* The turn still says it was not the coach talking; it just no longer says it in the
            vocabulary of the thing that failed. What the reader needs is that this one is
            weaker than the others, and why — the reason prints below the message. */}
        {entry.fallbackReason ? <Tag text="간단 계산" tone="clay" /> : null}
      </View>

      {/*
        What this coach looked up before speaking.

        Above the message because that is the order it happened in, and because it is the thing
        that makes the turn an agent's rather than a prompt's: the role chose these, the server
        ran them, and this list is the server's record of it — not a claim the model made about
        its own diligence.
      */}
      {entry.lookups?.length ? (
        <View style={{ gap: 3, paddingLeft: space.xs }}>
          {entry.lookups.map((lookup, position) => (
            <View key={position} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 4, height: 4, borderRadius: radius.pill, backgroundColor: skin.fg, opacity: 0.6 }} />
              <Txt variant="micro" tone="faint" numberOfLines={1} style={{ flexShrink: 1 }}>
                {lookup.label}
              </Txt>
            </View>
          ))}
        </View>
      ) : null}

      <View
        style={{
          alignSelf: 'flex-start',
          maxWidth: '100%',
          backgroundColor: color.surface,
          borderRadius: radius.lg,
          /* Squared off at the corner nearest the speaker, the way the reader's own bubble is
             squared off nearest them. It is the only thing in the layout that says which side
             of the conversation a line came from once the names scroll away. */
          borderTopLeftRadius: radius.sm,
          paddingHorizontal: space.base,
          paddingVertical: space.md,
        }}
      >
        <Txt variant="read">{entry.message}</Txt>
      </View>

      {/* What a rejection actually changed. Computed by comparing the two proposals, so it cannot
          claim a revision that did not happen — and when the strategist only reworded itself, the
          empty case says exactly that instead of staying quiet. */}
      {entry.revision ? <RevisionNote revision={entry.revision} /> : null}

      {/* The observation handed to the next coach, as the handoff it is. One line. */}
      {entry.finding ? (
        <Txt variant="caption" tone="muted">
          다음 코치에게 · {entry.finding.observation}
        </Txt>
      ) : null}

      {entry.finding ? <Receipts category={entry.finding.category} rows={rows} /> : null}

      {/* The reviewer's figures are the evidence for its verdict, and they are also four lines of
          numbers in the middle of a conversation. The verdict stays in the header above; the
          working goes one tap down, with its count in the summary so the tap is informed. */}
      {entry.review?.checks.length ? (
        <Disclosure summary="검토 근거" count={entry.review.checks.length}>
          <ReviewChecks checks={entry.review.checks} />
        </Disclosure>
      ) : null}

      {/* A doubt no rule could have found, labelled as the reviewer's opinion rather than as a
          finding — including when the verdict was 승인, so a qualified approval does not read as
          an unqualified one. */}
      {entry.review?.concern && entry.review.approved ? (
        <Notice tone="alert" title="승인하지만 걱정되는 점" detail={entry.review.concern} />
      ) : null}

      {entry.plan && !repeatsPlan ? <PlanCard plan={entry.plan} tone={role === '코치' ? 'final' : 'quiet'} /> : null}
      {entry.plan && repeatsPlan ? (
        <Txt variant="caption" tone="muted">
          검토를 통과한 제안을 그대로 확정했어요.
        </Txt>
      ) : null}

      {/* A correction the system had to make to this coach's own output is shown, not hidden. */}
      {entry.note ? <Notice tone="alert" title="자동으로 바로잡은 부분" detail={entry.note} /> : null}
      {entry.fallbackReason ? (
        <Txt variant="caption" tone="muted">
          {entry.fallbackReason}
        </Txt>
      ) : null}
      </View>
    </View>
  );
}

/**
 * The actual purchases behind what the analyst just said.
 *
 * The coaches are never told a merchant name — they argue over category totals, which is the
 * whole privacy design and is not changing. But "편의점을 12번 쓰셨어요" is a number about
 * someone's life that they cannot check, and the complaint was precisely that: the observation
 * did not connect to anything rememberable, and "건별로 결제 시간을 알려줘야 이게 뭐였는지
 * 찾아볼 것 같아".
 *
 * So the app answers that itself, from the rows already on the phone. The shop names and the
 * times are read out of local state and rendered here; nothing new is transmitted, and the
 * model's side of the conversation is untouched. Folded away by default — it is evidence for a
 * claim, not the claim.
 */
function Receipts({ category, rows }: { category: string; rows: Transaction[] }) {
  const mine = rows
    .filter((row) => row.category === category && row.amount > 0)
    .sort((a, b) => (a.date === b.date ? (a.time ?? '').localeCompare(b.time ?? '') : a.date.localeCompare(b.date)));

  if (mine.length < 2) return null;

  const total = mine.reduce((sum, row) => sum + row.amount, 0);

  return (
    <Disclosure summary={`${category} ${mine.length}건 · ${won(total)}`} count={mine.length}>
      <View style={{ gap: space.sm }}>
        {mine.map((row, index) => (
          <View
            /* No id on a Transaction: these are value objects built from a parsed file, and two
               identical purchases on one day are a real thing. Position is the only stable key. */
            key={index}
            style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm }}
          >
            <View style={{ flexShrink: 1, gap: 1 }}>
              <Txt variant="callout" numberOfLines={1}>
                {row.merchant}
              </Txt>
              {/* Date *and* time: the time is what makes a 4,300원 편의점 row identifiable as
                  the coffee on the way to work rather than one of eleven identical lines. */}
              <Num variant="micro" tone="faint">
                {row.date.slice(5).replace('-', '.')}
                {row.time ? ` ${row.time}` : ''}
              </Num>
            </View>
            <Num variant="bodyStrong">{won(row.amount)}</Num>
          </View>
        ))}
      </View>
    </Disclosure>
  );
}

function RevisionNote({ revision }: { revision: NonNullable<Entry['revision']> }) {
  return (
    <View
      style={{
        backgroundColor: color.sunken,
        borderRadius: radius.md,
        paddingHorizontal: space.base,
        paddingVertical: space.md,
        gap: space.sm,
      }}
    >
      <Txt variant="label" tone="muted">
        반려 사유 · {revision.ground}
      </Txt>

      {revision.changes.length ? (
        <View style={{ gap: space.xs }}>
          {revision.changes.map((change) => (
            <View key={change.label} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 6 }}>
              <Txt variant="micro" tone="faint">
                {change.label}
              </Txt>
              <Num variant="caption" tone="faint" style={{ textDecorationLine: 'line-through' }}>
                {change.from}
              </Num>
              <Txt variant="caption" tone="faint">
                →
              </Txt>
              <Num variant="bodyStrong">{change.to}</Num>
            </View>
          ))}
        </View>
      ) : (
        <Txt variant="label" tone="clay">
          바뀐 수치가 없습니다.
        </Txt>
      )}
    </View>
  );
}

/** The wait, in the speaker's colour. The stage above already names who and why. */
function Thinking({ role }: { role: Role | null }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm }}>
      {role ? <AgentAvatar role={role} size={32} /> : null}
      <View
        style={{
          backgroundColor: color.surface,
          borderRadius: radius.lg,
          borderTopLeftRadius: radius.sm,
          paddingHorizontal: space.base,
          paddingVertical: space.md,
        }}
      >
        <SpeakingDots role={role} />
      </View>
    </View>
  );
}

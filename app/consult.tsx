import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router } from 'expo-router';
import { Button, LinkButton } from '@/ui/Button';
import { Chip, ChipRow } from '@/ui/Chip';
import { Field } from '@/ui/Field';
import { Tag } from '@/ui/Figure';
import { Notice } from '@/ui/Notice';
import { Panel } from '@/ui/Panel';
import { KeyboardScreen, Screen, type ScrollHandle } from '@/ui/Screen';
import { Num, Txt } from '@/ui/Text';
import { TopBar } from '@/ui/TopBar';
import { AgentAvatar, AgentName } from '@/ui/AgentMark';
import { PlanCard, ReviewChecks } from '@/ui/PlanCard';
import { ProgressSheet } from '@/ui/ProgressSheet';
import { samePlan } from '@/domain/plan';
import type { Entry, Role } from '@/domain/agents/types';
import { useSession } from '@/state/session';
import { color, radius, space } from '@/theme/tokens';

/**
 * 상담 — the screen this rebuild is organised around.
 *
 * It is a conversation, so it is laid out as one: a single thread, the user's own words on the
 * right, the coaches' on the left. The web version put the shared state in a rail beside the
 * transcript; here the thread gets the whole width and the mechanics live behind 진행 자세히,
 * because the user is talking to people about their own money and does not need to be taught the
 * word "blackboard" to do it.
 *
 * What is *not* hidden: a rejection, a system correction, and the fact that a turn came from
 * rules rather than from the model. Those change what the advice is worth, so they stay inline.
 */
export default function ConsultRoute() {
  const { consult, summary } = useSession();
  const [draft, setDraft] = useState('');
  const [progressOpen, setProgressOpen] = useState(false);
  const scroller = useRef<ScrollHandle | null>(null);

  // Keep the newest turn in view as the coaches speak.
  useEffect(() => {
    const timer = setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 90);
    return () => clearTimeout(timer);
  }, [consult.entries.length, consult.busy]);

  // Opening this screen is what starts the consultation; a reopen must not start a second one.
  /* Depends on the function, not on the controller object: the session context rebuilds that
     object on every render, and depending on it ran this effect — and the opening request —
     over and over. */
  useEffect(() => {
    consult.start();
  }, [consult.start]);

  const lastAgent = [...consult.entries].reverse().find((entry) => entry.speaker !== 'user');
  const question = consult.waitingFor === 'user' ? lastAgent?.question : undefined;

  const send = (message: string) => {
    setDraft('');
    consult.answer(message);
  };

  return (
    <KeyboardScreen>
      <TopBar
        title="코치와 상담"
        step={1}
        onBack={() => router.back()}
        meta={summary?.period ? summary.period.from + ' ~ ' + summary.period.to + ' 내역 기준' : undefined}
        right={<LinkButton label="진행 자세히" tone="muted" onPress={() => setProgressOpen(true)} />}
      />

      <Screen
        onScrollRef={(node) => {
          scroller.current = node;
        }}
        action={
          consult.waitingFor === 'done' && !consult.busy ? (
            <Button label="진단 리포트 보기" full onPress={() => router.push('/report')} />
          ) : undefined
        }
      >
        {consult.entries.length === 0 && consult.busy ? (
          <Opening />
        ) : (
          consult.entries.map((entry, index) =>
            entry.speaker === 'user' ? (
              <UserTurn key={index} message={entry.message} />
            ) : (
              <AgentTurn
                key={index}
                entry={entry}
                role={entry.speaker as Role}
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
          )
        )}

        {consult.busy && consult.entries.length > 0 ? <Thinking role={consult.nextRole} /> : null}

        {consult.error ? (
          <Notice
            tone="alert"
            title="상담을 이어가지 못했어요"
            detail={consult.error}
            action={<Button label="다시 시도" kind="secondary" onPress={consult.retry} />}
          />
        ) : null}

        {question && !consult.busy ? (
          <Panel>
            <Txt variant="read" style={{ fontWeight: '600' }}>
              {question.text}
            </Txt>

            {question.options?.length ? (
              <View style={{ marginTop: space.md }}>
                <ChipRow>
                  {question.options.map((option) => (
                    <Chip key={option} label={option} onPress={() => send(option)} />
                  ))}
                </ChipRow>
              </View>
            ) : null}

            {/* Typing is always an option and is labelled as one. The chips are a shortcut for
                the common answers, never the whole set. */}
            <View style={{ marginTop: space.base }}>
              <Field
                label={question.options?.length ? '보기에 없으면 직접 적어주세요' : '편하게 적어주세요'}
                value={draft}
                onChangeText={setDraft}
                onSubmit={() => send(draft)}
                placeholder="예: 출근길에 마셔요"
                maxLength={400}
              />
              <View style={{ marginTop: space.sm, alignSelf: 'flex-start' }}>
                <Button label="보내기" disabled={!draft.trim()} onPress={() => send(draft)} />
              </View>
            </View>
          </Panel>
        ) : null}

        {consult.waitingFor === 'done' && !consult.busy ? (
          <Panel>
            {/* The rule-based path already prints its reason under the turn that used it;
                repeating it verbatim here read as two different problems rather than one. */}
            {consult.stopReason && consult.stopReason !== lastAgent?.fallbackReason ? (
              <View style={{ marginBottom: space.md }}>
                <Notice tone="alert" title="짚어둘 점" detail={consult.stopReason} />
              </View>
            ) : (
              <Txt variant="body" tone="muted" style={{ marginBottom: space.md }}>
                상담이 끝났어요. 진단 리포트에 결론과 계산 근거를 정리해 두었습니다.
              </Txt>
            )}

            <Field
              label="다른 제안을 받고 싶으면 알려주세요"
              value={draft}
              onChangeText={setDraft}
              onSubmit={() => send(draft)}
              placeholder="예: 편의점은 어떻게 줄일까요?"
              maxLength={400}
            />
            <View style={{ marginTop: space.sm, alignSelf: 'flex-start' }}>
              <Button label="다시 상담" kind="secondary" disabled={!draft.trim()} onPress={() => send(draft)} />
            </View>
          </Panel>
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

/** Before the first turn arrives. Says what is about to happen rather than spinning silently. */
function Opening() {
  return (
    <Panel tone="quiet">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <ActivityIndicator color={color.pine} />
        <Txt variant="body" tone="muted" accessibilityLiveRegion="polite" style={{ flex: 1 }}>
          내역을 보고 첫 질문을 준비하고 있어요. 금액 계산은 이미 끝났고, 지금은 무엇부터 줄일지 찾는 중입니다.
        </Txt>
      </View>
    </Panel>
  );
}

function UserTurn({ message }: { message: string }) {
  return (
    <View style={{ alignItems: 'flex-end' }}>
      <View
        style={{
          maxWidth: '86%',
          backgroundColor: color.ink,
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

function AgentTurn({ entry, role, repeatsPlan }: { entry: Entry; role: Role; repeatsPlan: boolean }) {
  const skin = color.role[role];

  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
        <AgentAvatar role={role} size={28} />
        <AgentName role={role} />
        {entry.review ? (
          entry.review.approved ? (
            <Tag text="승인" tone="pine" glyph="✓" />
          ) : (
            <Tag text="반려" tone="clay" glyph="↩" />
          )
        ) : null}
        {entry.fallbackReason ? <Tag text="규칙 기반 · AI 미사용" tone="clay" /> : null}
      </View>

      {/* A re-proposal says which objection it answers before it says anything else, so the second
          plan reads as a reply rather than as a fresh idea that happens to differ. */}
      {entry.revision ? <RevisionNote revision={entry.revision} /> : null}

      <View
        style={{
          backgroundColor: skin.bg,
          borderRadius: radius.lg,
          borderTopLeftRadius: radius.sm,
          paddingHorizontal: space.base,
          paddingVertical: space.md,
        }}
      >
        <Txt variant="read">{entry.message}</Txt>
      </View>

      {/* The observation handed to the next coach, shown as the handoff it is. */}
      {entry.finding ? (
        <View
          style={{
            borderLeftWidth: 3,
            borderLeftColor: color.hairlineStrong,
            paddingLeft: space.md,
            gap: 1,
          }}
        >
          <Txt variant="micro" tone="faint">
            다음 코치에게 넘긴 관찰
          </Txt>
          <Txt variant="caption" tone="muted">
            {entry.finding.observation}
          </Txt>
        </View>
      ) : null}

      {/* What the reviewer compared, with the figures. Its sentence alone said nothing. */}
      {entry.review?.checks.length ? (
        <Panel tone="quiet">
          <ReviewChecks checks={entry.review.checks} />
        </Panel>
      ) : null}

      {/* A doubt the rules could not have found, labelled as the reviewer's opinion rather than as
          a finding — including when the verdict was 승인, so a qualified approval does not read
          as an unqualified one. */}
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
      {entry.note ? <Notice tone="alert" title="시스템 메모" detail={entry.note} /> : null}
      {entry.fallbackReason ? (
        <Txt variant="caption" tone="muted">
          {entry.fallbackReason}
        </Txt>
      ) : null}
    </View>
  );
}

/**
 * What a rejection actually changed.
 *
 * The diff is computed in code from the two proposals, so this cannot claim a revision that did
 * not happen — and when the strategist only reworded itself, the empty case says exactly that
 * instead of staying quiet.
 */
function RevisionNote({ revision }: { revision: NonNullable<Entry['revision']> }) {
  return (
    <View
      style={{
        backgroundColor: color.sunken,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: color.hairline,
        paddingHorizontal: space.base,
        paddingVertical: space.md,
        gap: space.sm,
      }}
    >
      <Txt variant="caption" tone="muted">
        <Txt variant="bodyStrong">반려를 받고 다시 제안</Txt> · {revision.ground}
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

function Thinking({ role }: { role: Role | null }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      {role ? <AgentAvatar role={role} size={28} /> : null}
      <Txt variant="body" tone="muted" accessibilityLiveRegion="polite">
        {role ? role + '가 생각하고 있어요…' : '상담을 준비하고 있어요…'}
      </Txt>
    </View>
  );
}

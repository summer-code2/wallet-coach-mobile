import { View } from 'react-native';
import { LedgerRow } from '@/ui/Figure';
import { Meter } from '@/ui/Meter';
import { Notice } from '@/ui/Notice';
import { Panel } from '@/ui/Panel';
import { Sheet } from '@/ui/Sheet';
import { Num, Txt } from '@/ui/Text';
import { AgentAvatar } from '@/ui/AgentMark';
import { LIMITS } from '@/domain/agents/limits';
import { agentEntries, countRole, questionCount, rejectionCount } from '@/domain/agents/router';
import { ROLES, type Entry, type Role } from '@/domain/agents/types';
import { color, radius, space } from '@/theme/tokens';

/**
 * What is actually happening in the consultation, behind one tap.
 *
 * The web build gave this a permanent side rail. A phone has no side, and more importantly the
 * user does not need it: they are having a conversation, and the mechanics of who speaks next are
 * the app's problem, not theirs. So it lives in a sheet labelled 진행 자세히 — reachable for
 * anyone who wants to check that the collaboration was real, invisible to everyone else.
 *
 * Everything here is counted from the turns themselves. A consultation where the reviewer never
 * objected shows 반려 0 and says so; nothing on this sheet is a label we decided to print.
 */

/** What each role has actually done so far, counted rather than asserted. */
function roleState(entries: Entry[], role: Role): { detail: string; done: boolean } {
  const turns = countRole(entries, role);
  if (turns === 0) return { detail: '아직 발언 전', done: false };

  const mine = agentEntries(entries).filter((entry) => entry.speaker === role);
  const parts = ['발언 ' + turns + '회'];

  if (role === '분석가') {
    const asked = mine.filter((entry) => entry.question).length;
    if (asked) parts.push('질문 ' + asked);
  }
  if (role === '전략가') {
    const revised = mine.filter((entry) => entry.revision).length;
    if (revised) parts.push('재제안 ' + revised);
  }
  if (role === '검토관') {
    const rejected = mine.filter((entry) => entry.review?.approved === false).length;
    const approved = mine.filter((entry) => entry.review?.approved === true).length;
    if (rejected) parts.push('반려 ' + rejected);
    if (approved) parts.push('승인 ' + approved);
  }
  return { detail: parts.join(' · '), done: true };
}

export function ProgressSheet({
  open,
  onClose,
  entries,
  active,
  waitingFor,
}: {
  open: boolean;
  onClose: () => void;
  entries: Entry[];
  /** The role about to speak, when one is. */
  active: Role | null;
  waitingFor: 'idle' | 'agent' | 'user' | 'done';
}) {
  const history = agentEntries(entries);
  const usedFallback = history.some((entry) => entry.fallbackReason);
  const corrections = history.filter((entry) => entry.note).length;
  const revisions = history.filter((entry) => entry.revision).length;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="진행 자세히"
      subtitle={
        waitingFor === 'done'
          ? '상담이 끝났습니다'
          : waitingFor === 'user'
            ? '답변을 기다리고 있습니다'
            : '진행 중입니다'
      }
    >
      <Panel title="누가 무엇을 했나">
        <View style={{ gap: space.md }}>
          {ROLES.map((role) => {
            const { detail, done } = roleState(entries, role);
            const now = active === role;
            return (
              <View key={role} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <AgentAvatar role={role} size={30} />
                <View style={{ flex: 1, gap: 1 }}>
                  <Txt variant="bodyStrong">{role}</Txt>
                  <Num variant="caption" tone="muted">
                    {detail}
                  </Num>
                </View>
                <View
                  style={{
                    paddingHorizontal: space.sm,
                    paddingVertical: 3,
                    borderRadius: radius.pill,
                    backgroundColor: now ? color.amberSoft : done ? color.pineSoft : color.sunken,
                  }}
                >
                  <Txt variant="micro" tone={now ? 'ink' : done ? 'pine' : 'faint'}>
                    {now ? '말하는 중' : done ? '완료' : '대기'}
                  </Txt>
                </View>
              </View>
            );
          })}
        </View>
      </Panel>

      {/*
        The termination contract, as a live reading rather than a promise. A debate with no end
        condition is not a product — these are the ceilings in domain/agents/limits.ts, and when
        one is reached the coach closes the consultation carrying the unresolved objection.
      */}
      <Panel title="종료 조건" footnote="상한에 닿으면 코치가 미해결 쟁점을 적은 채로 마무리합니다.">
        <View style={{ gap: space.md }}>
          <Meter label="발언" used={history.length} cap={LIMITS.maxAgentTurns} />
          <Meter label="질문" used={questionCount(entries)} cap={LIMITS.maxQuestions} />
          <Meter label="반려" used={rejectionCount(entries)} cap={LIMITS.maxRejections} />
        </View>
      </Panel>

      <Panel title="이번 상담에서 실제로 일어난 일">
        <View style={{ gap: space.sm }}>
          <LedgerRow label="검토관이 반려한 횟수" value={rejectionCount(entries) + '회'} />
          <LedgerRow label="전략가가 수치를 바꿔 재제안" value={revisions + '회'} />
          <LedgerRow label="시스템이 발언을 고친 횟수" value={corrections + '회'} />
        </View>
      </Panel>

      {usedFallback ? (
        <Notice
          tone="alert"
          title="코치 없이 계산한 발언이 섞여 있어요"
          detail="해당 발언에 사유를 함께 적어두었습니다. 코치가 말한 것처럼 보이게 하지 않습니다."
        />
      ) : null}

      <Txt variant="caption" tone="faint">
        금액은 모두 이 앱이 직접 계산합니다. 코치는 무엇을 얼마나 바꿀지만 제안합니다.
      </Txt>
    </Sheet>
  );
}

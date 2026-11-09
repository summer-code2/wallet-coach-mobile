import { View } from 'react-native';
import { Tag } from '@/ui/Figure';
import { Num, Txt } from '@/ui/Text';
import { AgentAvatar, AgentName } from '@/ui/AgentMark';
import { collaborationTrail } from '@/domain/agents/router';
import type { Entry } from '@/domain/agents/types';
import { won } from '@/domain/format';
import { cadenceLabel } from '@/domain/plan';
import { color, space } from '@/theme/tokens';

/**
 * The evidence that the collaboration was real.
 *
 * It is easy to print four names in a row and call it a team. What makes it one is that a coach's
 * output *changed* because of another's, and this is where that shows: each step names who it
 * answered, a rejection is marked as a rejection, and a re-proposal is labelled with the fact
 * that it exists because the reviewer sent it back.
 *
 * The connecting line down the left is doing real work here — it is what makes the list read as a
 * chain of replies rather than four separate opinions.
 */
export function CollaborationTrail({ entries }: { entries: Entry[] }) {
  const trail = collaborationTrail(entries);
  if (!trail.length) return null;

  return (
    <View>
      {trail.map((step, order) => {
        const entry = entries[step.index];
        const answered = step.respondsTo === null ? null : entries[step.respondsTo];
        const last = order === trail.length - 1;

        return (
          <View key={step.index} style={{ flexDirection: 'row', gap: space.md }}>
            <View style={{ alignItems: 'center' }}>
              <AgentAvatar role={step.speaker} size={28} />
              {!last ? (
                <View style={{ width: 1, flex: 1, backgroundColor: color.hairlineStrong, marginVertical: 4 }} />
              ) : null}
            </View>

            <View style={{ flex: 1, paddingBottom: last ? 0 : space.lg, gap: space.xs }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
                <AgentName role={step.speaker} />
                {entry.review ? (
                  entry.review.approved ? (
                    <Tag text="승인" tone="pine" glyph="✓" />
                  ) : (
                    <Tag text="반려" tone="clay" glyph="↩" />
                  )
                ) : null}
                {step.becauseRejected ? <Tag text="반려 반영해 재제안" tone="neutral" /> : null}
              </View>

              {answered && answered.speaker !== 'user' ? (
                <Txt variant="micro" tone="faint">
                  {answered.speaker}의 {step.becauseRejected ? '반려' : '내용'}을 받아서
                </Txt>
              ) : null}

              <Txt variant="caption" tone="muted">
                {entry.message}
              </Txt>

              {/* "반려 반영해 재제안" above is a claim; this is the evidence, computed by
                  comparing the two proposals rather than asserted. */}
              {entry.revision?.changes.length ? (
                <View style={{ gap: 2 }}>
                  {entry.revision.changes.map((change) => (
                    <View key={change.label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, alignItems: 'baseline' }}>
                      <Txt variant="micro" tone="faint">
                        {change.label}
                      </Txt>
                      <Num variant="caption" tone="faint" style={{ textDecorationLine: 'line-through' }}>
                        {change.from}
                      </Num>
                      <Txt variant="caption" tone="faint">
                        →
                      </Txt>
                      <Num variant="label">{change.to}</Num>
                    </View>
                  ))}
                </View>
              ) : null}

              {entry.review?.concern && entry.review.approved ? (
                <Txt variant="caption" tone="clay">
                  승인하지만 걱정되는 점 · {entry.review.concern}
                </Txt>
              ) : null}

              {entry.plan ? (
                <Num variant="label" tone="pine">
                  → {entry.plan.category} · {cadenceLabel(entry.plan.cadence)} {entry.plan.frequency}회 · 1회{' '}
                  {won(entry.plan.unitAmount)}
                  {entry.plan.replacementCost > 0 ? ' → ' + won(entry.plan.replacementCost) : ''}
                </Num>
              ) : null}

              {entry.note ? (
                <Txt variant="caption" tone="clay">
                  자동으로 바로잡음 · {entry.note}
                </Txt>
              ) : null}

              {/*
                Token counts and the model name used to sit here. They are evidence for the
                developer, not information for a person reading their own coaching, so they are
                not rendered — they still come back from the API and still land in the server's
                agent-trace.log, which is where a run is actually evidenced.

                The rule-based marker below is NOT one of those internals: it tells the reader
                whether a model wrote this turn at all, and must never be hidden.
              */}
              {!entry.meta && entry.fallbackReason ? (
                <Txt variant="micro" tone="faint">
                  코치 없이 이 폰에서 계산한 발언
                </Txt>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

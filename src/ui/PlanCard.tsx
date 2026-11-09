import { View } from 'react-native';
import { LedgerRow } from '@/ui/Figure';
import { Num, Txt } from '@/ui/Text';
import { won } from '@/domain/format';
import { cadenceLabel, PERIODS_PER_YEAR, type Plan } from '@/domain/plan';
import type { ReviewCheck } from '@/domain/agents/types';
import { color, radius, space } from '@/theme/tokens';

/**
 * A plan, with its money.
 *
 * Every figure here came out of `calculateSavings`. The label says 예상 — this is what the plan
 * projects, never what the statements have shown, and the two are never allowed to look alike.
 * The model is forbidden from writing an amount at all, because when it was allowed to it
 * produced "1회 103,000원 × 주 2회 → 연 1,071만원" for someone whose real average was a fraction
 * of that.
 */
export function PlanCard({ plan, tone = 'quiet' }: { plan: Plan; tone?: 'quiet' | 'final' }) {
  const strong = tone === 'final';

  return (
    <View
      style={{
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: strong ? color.pineEdge : color.hairline,
        backgroundColor: strong ? color.pineSoft : color.sunken,
        paddingHorizontal: space.base,
        paddingVertical: space.md,
        gap: space.sm,
      }}
    >
      <Txt variant="heading">{plan.action}</Txt>
      <Num variant="caption" tone="muted">
        {plan.category} · {cadenceLabel(plan.cadence)} {plan.frequency}회 · 1회 {won(plan.unitAmount)}
        {plan.replacementCost > 0 ? ' → ' + won(plan.replacementCost) : ''}
      </Num>

      <View
        style={{
          flexDirection: 'row',
          gap: space.xl,
          paddingTop: space.sm,
          borderTopWidth: 1,
          borderTopColor: strong ? color.pineEdge : color.hairline,
        }}
      >
        <View style={{ gap: 1 }}>
          <Txt variant="micro" tone="faint">
            예상 절감 · 월
          </Txt>
          <Num variant="figureSm" tone={strong ? 'pine' : 'ink'}>
            {won(plan.savings.monthly)}
          </Num>
        </View>
        <View style={{ gap: 1 }}>
          <Txt variant="micro" tone="faint">
            예상 절감 · 연
          </Txt>
          <Num variant="figureSm">{won(plan.savings.annual)}</Num>
        </View>
      </View>

      <Txt variant="caption" tone="faint">
        계획대로 지켰을 때의 추정치입니다. 실제로 줄어든 금액은 다음 달 내역을 올리면 확인할 수 있어요.
      </Txt>
    </View>
  );
}

/**
 * How the saving was worked out, line by line.
 *
 * Shown because the number is the whole payoff and a user has every right to disbelieve it. Each
 * line is a value the plan already carries, so this is arithmetic the reader can follow rather
 * than a claim they have to accept.
 */
export function SavingsWorking({ plan }: { plan: Plan }) {
  const perOccurrence = Math.max(0, plan.unitAmount - plan.replacementCost);

  return (
    <View style={{ gap: space.sm }}>
      <LedgerRow label="1회 쓰던 금액" value={won(plan.unitAmount)} />
      <LedgerRow
        label="대체할 때 드는 돈"
        value={plan.replacementCost > 0 ? '− ' + won(plan.replacementCost) : '없음 (0원)'}
      />
      <LedgerRow rule label="한 번 바꿀 때 남는 돈" value={won(perOccurrence)} strong />
      <LedgerRow label="바꾸는 횟수" value={cadenceLabel(plan.cadence) + ' ' + plan.frequency + '회'} />
      <LedgerRow
        rule
        strong
        tone="pine"
        label={
          won(perOccurrence) +
          ' × ' +
          plan.frequency +
          '회 × ' +
          PERIODS_PER_YEAR[plan.cadence] +
          (plan.cadence === 'week' ? '주' : '개월')
        }
        value={'연 ' + won(plan.savings.annual)}
      />
      <Txt variant="caption" tone="faint">
        이 계산은 앱이 직접 합니다. 코치는 어떤 소비를 얼마나 바꿀지만 제안하고, 금액은 만지지 않습니다.
      </Txt>
    </View>
  );
}

/**
 * What the reviewer actually compared, and against what.
 *
 * It used to say only "확인했어요" — true, and useless: there was no way to tell whether it had
 * looked at the user's own words, at the statement, or at nothing. Every line here is computed
 * from the same rollups the verdict itself uses, so the explanation cannot drift from the badge
 * beside it. Each row carries its own ✓/✗ and a label, so the outcome never rests on colour.
 */
export function ReviewChecks({ checks }: { checks: ReviewCheck[] }) {
  if (!checks.length) return null;

  return (
    <View style={{ gap: space.md }}>
      {checks.map((check) => (
        <View key={check.label} style={{ flexDirection: 'row', gap: space.sm }}>
          <Txt variant="label" tone={check.passed ? 'pine' : 'clay'} style={{ width: 14 }}>
            {check.passed ? '✓' : '✗'}
          </Txt>
          <View style={{ flex: 1, gap: 1 }}>
            <Txt variant="label" tone={check.passed ? 'ink' : 'clay'}>
              {check.label}
              <Txt variant="caption" tone="faint">
                {check.passed ? '  통과' : '  문제 있음'}
              </Txt>
            </Txt>
            <Num variant="caption" tone="muted">
              {check.detail}
            </Num>
          </View>
        </View>
      ))}
    </View>
  );
}

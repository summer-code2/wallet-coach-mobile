import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/ui/Button';
import { Tag } from '@/ui/Figure';
import { Notice } from '@/ui/Notice';
import { Divider, Panel } from '@/ui/Panel';
import { Num, Txt } from '@/ui/Text';
import { won } from '@/domain/format';
import { mergeResults, ParseError, parseTransactionFiles } from '@/domain/parse-file';
import { comparePeriods, evaluatePlan, type Plan, type PlanOutcome } from '@/domain/plan';
import { analyzeTransactions, type Analysis } from '@/domain/transactions';
import { PickError, pickStatements } from '@/native/files';
import { rememberOutcome } from '@/native/coach-memory';
import { space } from '@/theme/tokens';

/**
 * Next period against this one.
 *
 * This is the only place in the app that reports 실제 감소액, and it comes entirely from the two
 * files' transaction rows. The plan's 예상 절감액 sits beside it as the target that was aimed at —
 * labelled differently, never added together, and never used to stand in for the other. Keeping
 * those two apart is the difference between a coaching app and a horoscope.
 *
 * The second file goes through the same parser as the first and is never persisted either.
 */

const OUTCOME: Record<PlanOutcome, { label: string; glyph: string; tone: 'pine' | 'clay' | 'neutral' }> = {
  achieved: { label: '목표 달성', glyph: '✓', tone: 'pine' },
  improved: { label: '줄긴 했어요', glyph: '↘', tone: 'neutral' },
  missed: { label: '아직 안 줄었어요', glyph: '→', tone: 'clay' },
};

export function NextMonthPanel({
  before,
  plan,
  onRecorded,
}: {
  before: Analysis;
  plan: Plan | null;
  /** Called after an outcome has been written, so the privacy screen's counts stay honest. */
  onRecorded?: () => void;
}) {
  const [after, setAfter] = useState<Analysis | null>(null);
  const [names, setNames] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    setBusy(true);
    setError('');
    try {
      const files = await pickStatements();
      if (!files.length) return;

      const outcomes = await parseTransactionFiles(files);
      const ok = outcomes.flatMap((item) => (item.status === 'ok' ? [item.result] : []));
      if (!ok.length) {
        const first = outcomes.find((item) => item.status === 'error');
        throw new ParseError(
          first && first.status === 'error'
            ? first.message
            : '열을 자동으로 찾지 못했어요. 올리기 화면에서 올리면 열을 직접 고를 수 있습니다.',
        );
      }
      const merged = mergeResults(ok);
      const analysis = analyzeTransactions(merged.transactions);
      setAfter(analysis);
      setNames(merged.files);

      /*
        The one place a promise meets a measurement. Recorded against the plan it was made for so
        the next consultation opens knowing whether the last one worked — which is the difference
        between coaching and a monthly horoscope.
      */
      if (plan) {
        const row = comparePeriods(before, analysis, [plan]).find((item) => item.category === plan.category);
        const verdict = row ? evaluatePlan(row) : null;
        if (row && verdict) void rememberOutcome(plan.category, row.actualReduction, verdict).then(onRecorded);
      }
    } catch (cause) {
      setError(
        cause instanceof ParseError || cause instanceof PickError ? cause.message : '파일을 읽지 못했습니다.',
      );
      setAfter(null);
    } finally {
      setBusy(false);
    }
  };

  const rows = after ? comparePeriods(before, after, plan ? [plan] : []).slice(0, 6) : [];

  return (
    <Panel
      title="다음 달에 정말 줄었는지 확인"
      footnote="카테고리 지출 변화는 생활 사정에 따라서도 움직입니다. 이 수치는 플랜을 지켰다는 증거가 아니라, 지출이 실제로 어떻게 변했는지를 보여주는 값입니다."
    >
      <Txt variant="body" tone="muted">
        다음 달 이용내역을 올리면 카테고리별로 <Txt variant="bodyStrong">실제로 줄어든 금액</Txt>을 계산해
        드려요. 위의 예상 절감액과는 별개입니다.
      </Txt>

      <View style={{ marginTop: space.md, alignSelf: 'flex-start' }}>
        <Button
          label={busy ? '읽는 중…' : after ? '다른 파일로 다시' : '다음 달 파일 올리기'}
          kind="secondary"
          busy={busy}
          onPress={() => void load()}
        />
      </View>

      {error ? (
        <View style={{ marginTop: space.md }}>
          <Notice tone="alert" title="비교하지 못했어요" detail={error} />
        </View>
      ) : null}

      {after ? (
        <View style={{ marginTop: space.base, gap: space.md }}>
          <Num variant="caption" tone="faint">
            비교 대상: {names.join(', ')} · {after.transactionCount}건
          </Num>

          {rows.map((row, index) => {
            const outcome = evaluatePlan(row);
            return (
              <View key={row.category} style={{ gap: space.xs }}>
                {index > 0 ? <Divider /> : null}
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: space.sm,
                    marginTop: index > 0 ? space.sm : 0,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.sm, flexShrink: 1 }}>
                    <Txt variant="bodyStrong">{row.category}</Txt>
                    {row.plan ? <Txt variant="micro" tone="faint">플랜 대상</Txt> : null}
                  </View>
                  {outcome ? (
                    <Tag text={OUTCOME[outcome].label} glyph={OUTCOME[outcome].glyph} tone={OUTCOME[outcome].tone} />
                  ) : null}
                </View>

                <Num variant="body" tone="muted">
                  {won(row.before)} → {won(row.after)} ·{' '}
                  <Num variant="bodyStrong" tone={row.actualReduction > 0 ? 'pine' : row.actualReduction < 0 ? 'clay' : 'ink'}>
                    {row.actualReduction > 0
                      ? '실제 ' + won(row.actualReduction) + ' 감소'
                      : row.actualReduction < 0
                        ? '실제 ' + won(-row.actualReduction) + ' 증가'
                        : '변화 없음'}
                  </Num>
                </Num>

                {row.plan ? (
                  <Num variant="caption" tone="faint">
                    플랜의 월 목표였던 예상 절감액: {won(row.plan.savings.monthly)}
                  </Num>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}
    </Panel>
  );
}

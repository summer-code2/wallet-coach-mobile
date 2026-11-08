import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Button } from '@/ui/Button';
import { Notice, Waiting } from '@/ui/Notice';
import { Num, Txt } from '@/ui/Text';
import { AgentFace } from '@/ui/AgentFace';
import { Block, Shell, Surface } from '@/ui/admin/Shell';
import { fetchRun, fetchRuns, type RunStep, type RunSummary } from '@/api/admin';
import { color, radius, space } from '@/theme/tokens';

/**
 * 실행 기록 — what the agents actually did, turn by turn.
 *
 * One row is one HTTP turn, not one consultation: the server is stateless, so a four-role
 * consultation lands as five or six separate requests and no key exists to group them. Calling
 * a row 상담 would be a lie the first time someone counted them.
 *
 * The app shows a user their own consultation. This shows the operator every consultation, as
 * the thing it is operationally: a sequence of model calls that either held together or fell
 * back to rules. The questions it answers are the ones you ask when something looks wrong —
 * which role failed, was it the same role every time, did a repair fix it, how long did it take.
 *
 * Master-detail rather than two pages: a run id is meaningless to read, so picking one has to
 * keep the list visible beside it.
 */
export default function AdminRuns() {
  const { run: runParam } = useLocalSearchParams<{ run?: string }>();
  const [runs, setRuns] = useState<RunSummary[] | null>(null);
  const [selected, setSelected] = useState<string | null>(runParam ?? null);
  const [steps, setSteps] = useState<RunStep[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    fetchRuns()
      .then((payload) => {
        setRuns(payload.runs);
        setSelected((current) => current ?? payload.runs[0]?.runId ?? null);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : '불러오지 못했습니다.'));
  }, []);

  useEffect(load, [load]);

  useEffect(() => {
    if (!selected) return;
    setSteps(null);
    let live = true;
    void fetchRun(selected)
      .then((payload) => live && setSteps(payload.steps))
      .catch(() => live && setSteps([]));
    return () => {
      live = false;
    };
  }, [selected]);

  const current = runs?.find((item) => item.runId === selected) ?? null;

  return (
    <Shell
      title="실행 기록"
      subtitle={runs ? `${runs.length}개 턴 · 최근 순` : '불러오는 중'}
      action={<Button label="새로고침" kind="secondary" onPress={load} />}
    >
      {error ? <Notice tone="alert" title="서버에 연결하지 못했습니다" detail={error} /> : null}
      {!runs && !error ? <Waiting message="기록을 읽는 중입니다" /> : null}

      {runs ? (
        <View style={{ flexDirection: 'row', gap: space.lg, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <View style={{ flexGrow: 1, flexBasis: 320, gap: space.md }}>
            <Block title="턴 목록">
              <Surface padded={false}>
                {runs.slice(0, 60).map((item, index) => (
                  <Pressable
                    key={item.runId}
                    accessibilityRole="button"
                    accessibilityState={{ selected: item.runId === selected }}
                    onPress={() => setSelected(item.runId)}
                    style={({ pressed }) => ({
                      paddingHorizontal: space.lg,
                      paddingVertical: space.md,
                      borderTopWidth: index === 0 ? 0 : 1,
                      borderTopColor: color.sunken,
                      backgroundColor:
                        item.runId === selected ? color.brandSoft : pressed ? color.sunken : 'transparent',
                      gap: 4,
                    })}
                  >
                    {/* The face alone is not enough in a list: these rows are scanned, and a
                        column of 20px glyphs with no words is a column you have to decode. */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                      {item.roles.length ? (
                        <>
                          <View style={{ flexDirection: 'row', gap: 2 }}>
                            {item.roles.map((role, position) => (
                              <AgentFace key={position} role={role} size={20} />
                            ))}
                          </View>
                          <Txt variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
                            {item.roles.join(' → ')}
                          </Txt>
                        </>
                      ) : (
                        <Txt variant="label" tone="faint">
                          발언 없음
                        </Txt>
                      )}
                    </View>
                    <Num variant="micro" tone="faint">
                      {item.startedAt.slice(5, 16).replace('T', ' ')} · {(item.durationMs / 1000).toFixed(1)}초
                      {item.fallbacks ? ' · 규칙' : ''}
                      {item.errors ? ' · 오류' : ''}
                    </Num>
                  </Pressable>
                ))}
              </Surface>
            </Block>
          </View>

          <View style={{ flexGrow: 3, flexBasis: 420, gap: space.lg }}>
            {current ? <RunDetail run={current} steps={steps} /> : null}
          </View>
        </View>
      ) : null}
    </Shell>
  );
}

function RunDetail({ run, steps }: { run: RunSummary; steps: RunStep[] | null }) {
  return (
    <>
      <Block title="이 턴">
        <Surface>
          <View style={{ gap: space.md }}>
            <Row label="시작" value={run.startedAt.replace('T', ' ').slice(0, 19)} />
            <Row label="소요" value={`${(run.durationMs / 1000).toFixed(1)}초`} />
            <Row label="확정된 발언" value={`${run.turns}회`} />
            <Row label="반려" value={`${run.rejections}회`} tone={run.rejections ? 'clay' : 'muted'} />
            <Row label="재요청" value={`${run.repairs}회`} tone={run.repairs ? 'clay' : 'muted'} />
            <Row label="규칙 기반 전환" value={`${run.fallbacks}회`} tone={run.fallbacks ? 'clay' : 'muted'} />
            <Row label="토큰" value={`입력 ${run.inputTokens.toLocaleString('ko-KR')} · 출력 ${run.outputTokens.toLocaleString('ko-KR')}`} />
            <Row label="모델" value={run.models.join(', ') || '—'} />
            {run.plan ? <Row label="최종 플랜" value={run.plan} /> : null}
          </View>
        </Surface>
      </Block>

      <Block title="단계별 기록" trailing={<Txt variant="micro" tone="faint">{steps ? `${steps.length}줄` : ''}</Txt>}>
        <Surface padded={false}>
          {steps === null ? (
            <View style={{ padding: space.lg }}>
              <Waiting message="추적을 읽는 중입니다" />
            </View>
          ) : steps.length === 0 ? (
            <View style={{ padding: space.lg }}>
              <Txt variant="body" tone="muted">
                이 실행의 추적 기록이 없습니다.
              </Txt>
            </View>
          ) : (
            steps.map((step, index) => <StepRow key={index} step={step} first={index === 0} />)
          )}
        </Surface>
      </Block>
    </>
  );
}

/** What each event means, in the operator's language rather than the log's. */
const EVENT_LABEL: Record<string, string> = {
  request: '모델 호출',
  response: '응답 수신',
  completed: '턴 확정',
  repair: '형식 오류 · 재요청',
  fallback: '규칙 기반으로 전환',
  error: '실패',
  'assist-request': '정리 도우미 호출',
  'assist-response': '정리 도우미 응답',
};

const TROUBLE = new Set(['repair', 'fallback', 'error']);

function StepRow({ step, first }: { step: RunStep; first: boolean }) {
  const trouble = step.event ? TROUBLE.has(step.event) : false;

  return (
    <View
      style={{
        flexDirection: 'row',
        gap: space.md,
        alignItems: 'flex-start',
        paddingHorizontal: space.lg,
        paddingVertical: space.md,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: color.sunken,
        backgroundColor: trouble ? color.claySoft : 'transparent',
      }}
    >
      <Num variant="micro" tone="faint" style={{ width: 62 }}>
        {step.at.slice(11, 19)}
      </Num>

      {step.role ? <AgentFace role={step.role} size={22} /> : <View style={{ width: 22 }} />}

      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
          <Txt variant="label" tone={trouble ? 'clay' : 'ink'}>
            {step.role ?? '시스템'}
          </Txt>
          <Txt variant="caption" tone="muted">
            {step.event ? (EVENT_LABEL[step.event] ?? step.event) : ''}
          </Txt>
          {step.approved === false ? (
            <View style={{ backgroundColor: color.claySoft, borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 2 }}>
              <Txt variant="micro" tone="clay">
                반려
              </Txt>
            </View>
          ) : null}
          {step.repaired ? (
            <View style={{ backgroundColor: color.amberSoft, borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 2 }}>
              <Txt variant="micro" tone="muted">
                재요청 후 성공
              </Txt>
            </View>
          ) : null}
        </View>

        {step.plan ? (
          <Num variant="caption" tone="pine">
            {step.plan}
          </Num>
        ) : null}
        {step.reason ? (
          <Txt variant="caption" tone="muted">
            {step.reason}
          </Txt>
        ) : null}
        {step.note ? (
          <Txt variant="caption" tone="clay">
            시스템 메모 · {step.note}
          </Txt>
        ) : null}
        {step.inputTokens !== null ? (
          <Num variant="micro" tone="faint">
            {step.model} · 입력 {step.inputTokens?.toLocaleString('ko-KR')} · 출력{' '}
            {step.outputTokens?.toLocaleString('ko-KR')}
          </Num>
        ) : null}
      </View>
    </View>
  );
}

function Row({ label, value, tone = 'ink' }: { label: string; value: string; tone?: 'ink' | 'muted' | 'clay' }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md, alignItems: 'baseline' }}>
      <Txt variant="body" tone="muted" style={{ flexShrink: 1 }}>
        {label}
      </Txt>
      <Num variant="bodyStrong" tone={tone === 'ink' ? 'ink' : tone} style={{ flexShrink: 1, textAlign: 'right' }}>
        {value}
      </Num>
    </View>
  );
}

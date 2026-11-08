import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Button } from '@/ui/Button';
import { Notice, Waiting } from '@/ui/Notice';
import { Num, Txt } from '@/ui/Text';
import { Block, Shell, Stat, StatRow, Surface } from '@/ui/admin/Shell';
import { fetchOverview, type Overview, type RunSummary } from '@/api/admin';
import { color, radius, space } from '@/theme/tokens';

/**
 * 대시보드 — is it working, and what is it costing.
 *
 * A note on the unit, because it is easy to misread: one *실행* is one HTTP turn, not one
 * consultation. The server keeps no session — the phone posts the whole blackboard every turn —
 * so a single four-role consultation arrives as five or six independent requests with five or
 * six run ids, and there is no key to group them back together afterwards. Everything on this
 * page counts turns, and says so.
 *
 * Two questions, in that order, and the page is laid out as the answers. The budget is first
 * because it is the one number with a ceiling: a consultation costs real money against a cap
 * the operator set, and running out of it looks to a user exactly like the app being broken.
 *
 * Every figure is counted from the ledger or the run log. There is no "uptime 99.9%" here and
 * no sparkline of invented data — a dashboard that shows a number nobody computed is worse than
 * one with fewer numbers.
 */
export default function AdminHome() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setBusy(true);
    setError('');
    fetchOverview()
      .then(setData)
      .catch((cause) => setError(cause instanceof Error ? cause.message : '불러오지 못했습니다.'))
      .finally(() => setBusy(false));
  }, []);

  useEffect(load, [load]);

  const usd = (value: number | null | undefined, digits = 4) =>
    value === null || value === undefined ? '—' : `$${value.toFixed(digits)}`;

  const budget = data?.budget;
  const used = budget?.committedUsd ?? 0;
  const limit = budget?.limitUsd ?? 0;
  const share = limit > 0 ? Math.min(1, used / limit) : 0;

  return (
    <Shell
      title="대시보드"
      subtitle={data ? data.server.message : '서버 상태를 확인하는 중'}
      action={<Button label="새로고침" kind="secondary" busy={busy} onPress={load} />}
    >
      {error ? <Notice tone="alert" title="서버에 연결하지 못했습니다" detail={error} /> : null}
      {!data && !error ? <Waiting message="서버를 읽는 중입니다" /> : null}

      {data ? (
        <>
          <StatRow>
            <Stat
              label="이번 예산"
              value={usd(budget?.committedUsd, 3)}
              hint={`상한 ${usd(budget?.limitUsd, 2)} · ${Math.round(share * 100)}% 사용`}
              tone={share > 0.85 ? 'clay' : 'pine'}
            />
            <Stat label="모델 호출" value={String(budget?.calls ?? 0)} hint={`주력 모델 ${data.server.headlineModel}`} />
            <Stat
              label="최근 24시간 실행"
              value={String(data.activity.runsLast24h)}
              hint={`전체 ${data.activity.runsTotal}회 · 상담 1건 = 보통 5~6회`}
            />
            <Stat
              label="턴당 소요"
              value={`${(data.activity.medianDurationMs / 1000).toFixed(1)}초`}
              hint="실행 1회 중앙값"
            />
          </StatRow>

          {/* The ceiling, drawn. A percentage in text does not convey "nearly out" the way a
              bar that is nearly full does, and running out is the failure this page exists to
              prevent. */}
          <Block
            title="예산 소진"
            trailing={
              <Txt variant="micro" tone="faint">
                승인 상한 {usd(budget?.approvedCeilingUsd, 2)}
              </Txt>
            }
          >
            <Surface>
              <View style={{ gap: space.md }}>
                <View style={{ height: 12, borderRadius: radius.pill, backgroundColor: color.sunken, overflow: 'hidden' }}>
                  <View
                    style={{
                      width: `${Math.max(share * 100, 1)}%`,
                      height: '100%',
                      borderRadius: radius.pill,
                      backgroundColor: share > 0.85 ? color.clay : color.pine,
                    }}
                  />
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Num variant="caption" tone="muted">
                    쓴 돈 {usd(budget?.spentUsd, 4)}
                  </Num>
                  <Num variant="caption" tone="muted">
                    남은 돈 {usd(limit - used, 4)}
                  </Num>
                </View>
              </View>
            </Surface>
          </Block>

          <Block title="날짜별 사용" trailing={<Txt variant="micro" tone="faint">토큰 기준 추정</Txt>}>
            <Surface>
              <DailyChart daily={data.daily} />
              <Txt variant="caption" tone="faint" style={{ marginTop: space.md }}>
                장부가 기록한 실제 결제액이 기준이고, 위 막대는 그 금액을 토큰 수로 날짜에 나눈 추정입니다.
                캐시 적중이나 취소된 예약 때문에 합계가 조금 다를 수 있어요.
              </Txt>
            </Surface>
          </Block>

          <Block
            title="품질 지표"
            trailing={<Txt variant="micro" tone="faint">확정된 {data.activity.turnsTotal}턴 기준</Txt>}
          >
            <StatRow>
              <Stat
                label="검토관 반려"
                value={String(data.activity.rejections)}
                hint="제안이 되돌아간 횟수"
                tone={data.activity.rejections > 0 ? 'ink' : 'ink'}
              />
              <Stat
                label="응답 재요청"
                value={String(data.activity.repairs)}
                hint="형식이 틀려 다시 물은 횟수"
                tone={data.activity.repairs > 0 ? 'clay' : 'ink'}
              />
              <Stat
                label="규칙 기반 전환"
                value={String(data.activity.fallbacks)}
                hint="모델 없이 계산한 턴"
                tone={data.activity.fallbacks > 0 ? 'clay' : 'ink'}
              />
              <Stat
                label="오류"
                value={String(data.activity.errors)}
                hint="턴이 실패한 횟수"
                tone={data.activity.errors > 0 ? 'clay' : 'pine'}
              />
            </StatRow>
          </Block>

          <Block
            title="최근 실행"
            trailing={
              <Pressable accessibilityRole="link" onPress={() => router.push('/admin/runs')} hitSlop={8}>
                <Txt variant="label" tone="brand">
                  전체 보기
                </Txt>
              </Pressable>
            }
          >
            <Surface padded={false}>
              {data.recentRuns.slice(0, 8).map((run, index) => (
                <RunRow key={run.runId} run={run} first={index === 0} />
              ))}
              {!data.recentRuns.length ? (
                <View style={{ padding: space.lg }}>
                  <Txt variant="body" tone="muted">
                    아직 기록된 실행이 없습니다.
                  </Txt>
                </View>
              ) : null}
            </Surface>
          </Block>
        </>
      ) : null}
    </Shell>
  );
}

/**
 * Spend per day.
 *
 * Bars rather than a line: these are discrete days with gaps between them, and a line between
 * two days implies a value on the hours in between that nobody measured. Every bar is labelled
 * with its own day, and the tallest carries the figure — labelling all of them turns a chart
 * into a table.
 */
function DailyChart({ daily }: { daily: Overview['daily'] }) {
  if (!daily.length) {
    return (
      <Txt variant="body" tone="muted">
        아직 사용 기록이 없습니다.
      </Txt>
    );
  }

  const peak = Math.max(...daily.map((row) => row.usd), 0.0001);

  return (
    /* Fixed-width columns, left-aligned. Flexed columns made two days of data look like a
       mostly empty box: each bar sat marooned in the middle of a 300px column. A bar chart
       should grow rightwards as days accumulate, not stretch to fill. */
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.md, height: 148 }}>
      {daily.map((row) => {
        const height = Math.max(4, (row.usd / peak) * 104);
        const tallest = row.usd === peak;
        return (
          <View key={row.day} style={{ width: 52, alignItems: 'center', gap: 6 }}>
            {tallest ? (
              <Num variant="micro" tone="pine">
                ${row.usd.toFixed(3)}
              </Num>
            ) : null}
            <View
              accessible
              accessibilityLabel={`${row.day} $${row.usd.toFixed(4)}, 상담 ${row.runs}회`}
              style={{
                width: '100%',
                height,
                borderRadius: radius.sm,
                backgroundColor: tallest ? color.pine : color.pineDim,
              }}
            />
            <Num variant="micro" tone="faint">
              {row.day.slice(5).replace('-', '.')}
            </Num>
          </View>
        );
      })}
    </View>
  );
}

function RunRow({ run, first }: { run: RunSummary; first: boolean }) {
  const trouble = run.fallbacks > 0 || run.errors > 0;

  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push({ pathname: '/admin/runs', params: { run: run.runId } })}
      style={({ pressed }) => ({
        paddingHorizontal: space.lg,
        paddingVertical: space.md,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: color.sunken,
        backgroundColor: pressed ? color.sunken : 'transparent',
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
      })}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="bodyStrong" numberOfLines={1}>
          {run.plan ?? (run.turns ? `${run.roles.join(' → ')}` : '진행 없음')}
        </Txt>
        <Num variant="micro" tone="faint">
          {run.startedAt.slice(5, 16).replace('T', ' ')} · {run.turns}턴 ·{' '}
          {(run.durationMs / 1000).toFixed(1)}초
          {run.rejections ? ` · 반려 ${run.rejections}` : ''}
        </Num>
      </View>

      {trouble ? (
        <View style={{ backgroundColor: color.claySoft, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 }}>
          <Txt variant="micro" tone="clay">
            {run.errors ? '오류' : '규칙 기반'}
          </Txt>
        </View>
      ) : null}

      <Txt variant="caption" tone="faint">
        ›
      </Txt>
    </Pressable>
  );
}

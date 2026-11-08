import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/ui/Button';
import { Notice, Waiting } from '@/ui/Notice';
import { Num, Txt } from '@/ui/Text';
import { AgentFace } from '@/ui/AgentFace';
import { ROLE_TRAIT } from '@/ui/AgentMark';
import { Block, Shell, Surface } from '@/ui/admin/Shell';
import { fetchConfig, type ConfigView, type JobConfigView } from '@/api/admin';
import { ROLES, type Role } from '@/domain/agents/types';
import { color, radius, space } from '@/theme/tokens';

/**
 * 에이전트 설정 — what each role runs on, and where the debate is required to stop.
 *
 * Read-only, and that is the honest shape rather than an unfinished one. These values decide
 * what a consultation costs and whether it can terminate; editing them from a browser on a LAN
 * would put the spend ceiling one mis-tap away, and every one of them already lives in a
 * reviewed file with a comment explaining the number. The console's job is to make the running
 * configuration visible — an operator who has to read source to find out which model the
 * reviewer is on cannot answer "why did this cost that".
 *
 * Read straight from `server/ai/models` and `domain/agents/limits` on every request, so this
 * page cannot drift from behaviour.
 */
export default function AdminConfig() {
  const [data, setData] = useState<ConfigView | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    fetchConfig()
      .then(setData)
      .catch((cause) => setError(cause instanceof Error ? cause.message : '불러오지 못했습니다.'));
  }, []);

  useEffect(load, [load]);

  const byJob = (job: string) => data?.jobs.find((item) => item.job === job);

  return (
    <Shell
      title="에이전트 설정"
      subtitle="지금 서버가 실제로 쓰고 있는 값입니다"
      action={<Button label="새로고침" kind="secondary" onPress={load} />}
    >
      {error ? <Notice tone="alert" title="서버에 연결하지 못했습니다" detail={error} /> : null}
      {!data && !error ? <Waiting message="설정을 읽는 중입니다" /> : null}

      {data ? (
        <>
          <Block title="역할별 모델">
            <View style={{ gap: space.md }}>
              {ROLES.map((role) => {
                const job = byJob(role);
                return job ? <JobCard key={role} role={role} job={job} /> : null;
              })}
            </View>
          </Block>

          <Block title="그 밖의 작업">
            <View style={{ gap: space.md }}>
              {data.jobs
                .filter((job) => !ROLES.includes(job.job as Role))
                .map((job) => (
                  <JobCard key={job.job} job={job} />
                ))}
            </View>
          </Block>

          <Notice tone="quiet" title="추론 강도" detail={data.reasoningNote} />

          <Block title="토론 종료 조건" trailing={<Txt variant="micro" tone="faint">domain/agents/limits.ts</Txt>}>
            <Surface>
              <View style={{ gap: space.md }}>
                {LIMIT_LABEL.map(([key, label, why]) =>
                  data.limits[key] === undefined ? null : (
                    <View key={key} style={{ gap: 2 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
                        <Txt variant="bodyStrong" style={{ flexShrink: 1 }}>
                          {label}
                        </Txt>
                        <Num variant="bodyStrong" tone="pine">
                          {data.limits[key]}
                        </Num>
                      </View>
                      <Txt variant="caption" tone="muted">
                        {why}
                      </Txt>
                    </View>
                  ),
                )}
              </View>
            </Surface>
          </Block>

          <Block title="모델 단가" trailing={<Txt variant="micro" tone="faint">1M 토큰당 USD</Txt>}>
            <Surface padded={false}>
              {data.models.map((model, index) => (
                <View
                  key={model.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: space.md,
                    paddingHorizontal: space.lg,
                    paddingVertical: space.md,
                    borderTopWidth: index === 0 ? 0 : 1,
                    borderTopColor: color.sunken,
                  }}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt variant="bodyStrong">{model.id}</Txt>
                    <Num variant="micro" tone="faint">
                      컨텍스트 {(model.contextWindow / 1000).toFixed(0)}K
                      {model.supportsImageInput ? ' · 이미지 입력 가능' : ''}
                    </Num>
                  </View>
                  <Num variant="caption" tone="muted">
                    입력 ${model.inputPerM}
                  </Num>
                  <Num variant="caption" tone="muted">
                    출력 ${model.outputPerM}
                  </Num>
                </View>
              ))}
            </Surface>
          </Block>
        </>
      ) : null}
    </Shell>
  );
}

/** The ceilings, with the reason each one exists — the same reasons the source file gives. */
const LIMIT_LABEL: [string, string, string][] = [
  ['maxAgentTurns', '한 상담의 최대 발언', '유료 호출의 절대 상한입니다. 여기 닿으면 코치가 미해결 쟁점을 적고 마무리합니다.'],
  ['maxQuestions', '사용자에게 묻는 횟수', '대화이지 설문이 아니므로 제한합니다.'],
  ['maxAnalystTurns', '분석가 발언', '한 번은 관찰, 한 번은 무엇을 지킬지 묻기.'],
  ['maxRejections', '검토관 반려', '반려 한 번은 기여, 세 번은 루프입니다.'],
  ['maxJudgementRejections', '판단에 근거한 반려', '코드로 검증 못 하는 반려는 한 번까지만 허용합니다.'],
  ['maxRepairAttempts', '형식 오류 재요청', '한 번. 두 번째는 가장 비싼 턴을 두 배로 쓰는 일입니다.'],
];

function JobCard({ role, job }: { role?: Role; job: JobConfigView }) {
  return (
    <Surface>
      <View style={{ flexDirection: 'row', gap: space.base, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        {role ? <AgentFace role={role} size={40} /> : null}

        <View style={{ flex: 1, minWidth: 180, gap: 2 }}>
          <Txt variant="bodyStrong">{job.job}</Txt>
          <Txt variant="caption" tone="muted">
            {role ? ROLE_TRAIT[role] : '화면 뒤에서 도는 작업'}
          </Txt>
        </View>

        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <View style={{ backgroundColor: color.sunken, borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 3 }}>
            <Num variant="label">{job.model}</Num>
          </View>
          <Num variant="micro" tone="faint">
            출력 상한 {job.maxOutputTokens.toLocaleString('ko-KR')} · 추론 {job.reasoningEffort}
          </Num>
          <Num variant="micro" tone="faint">
            1M당 입력 ${job.inputPerM} · 출력 ${job.outputPerM}
          </Num>
        </View>
      </View>
    </Surface>
  );
}

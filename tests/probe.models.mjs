/**
 * The cheapest possible check that the request shape is actually accepted.
 *
 * Everything about the gpt-5.x call — omitting `temperature`, sending `max_completion_tokens`
 * instead of `max_tokens`, `reasoning_effort`, and a strict `json_schema` whose descriptions are
 * in Korean — was derived from the documentation and verified only against unit tests. If any of
 * it is wrong the API answers 400, and every consultation turn silently becomes a rule-based
 * fallback. One minimal call per distinct model settles it for a fraction of a cent.
 *
 * Deliberately not a consultation: the prompts are a few words, so the input cost is negligible
 * and only the output cap matters. It goes through `callJson`, so the budget guard applies.
 *
 *   node tests/probe.models.mjs
 */

import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';

const here = resolve(import.meta.dirname, '..', 'server');
loadEnv({ path: resolve(here, '.env'), quiet: true });
process.env.AI_BUDGET_FILE ??= resolve(here, '.data/ai-budget.json');
process.env.AI_TRACE_FILE ??= resolve(here, '.data/agent-trace.log');

const { callJson, getAiStatus } = await import('../server/ai/provider.ts');
const { jobConfig, specOf } = await import('../server/ai/models.ts');

/** One job per distinct model, so each spec in the registry is exercised once. */
const PROBES = [
  { job: '분석가', why: 'gpt-5.4-mini — 추론 모델 파라미터 + strict 스키마' },
  { job: '전략가', why: 'gpt-5.4 — 같은 파라미터, 다른 모델' },
  { job: 'assist', why: '정리 도우미 — when 필수 스키마' },
];

/** Minimal inputs that still satisfy each schema, so the model has something valid to return. */
const INPUT = {
  분석가: {
    system:
      '당신은 소비 코칭 팀의 분석가입니다. 아래 집계만 보고 짧게 답하세요. 지어내지 마세요.',
    user: JSON.stringify({ 카테고리별집계: [{ category: '카페', 총액: 64100, 건수: 16 }] }),
  },
  전략가: {
    system: '당신은 소비 코칭 팀의 전략가입니다. 아래 집계로 절약 행동 하나를 제안하세요. 금액은 계산하지 마세요.',
    user: JSON.stringify({ 카테고리별집계: [{ category: '카페', 총액: 64100, 건수: 16, '1회평균': 4006 }] }),
  },
  assist: {
    system: '당신은 카드 내역 정리를 돕는 도우미입니다. when은 반드시 채우세요.',
    user: JSON.stringify({ 사용자설명: '주유소 결제는 전부 회사 출장비예요.', 사용가능카테고리: ['주유', '카페'] }),
  },
};

const status = () => getAiStatus();

const before = status();
if (!before.ready) {
  console.error('AI를 쓸 수 없는 상태입니다:', before.message);
  process.exit(1);
}

console.log('요청 형태 검증 (최소 호출)');
console.log(`  예산 시작   $${before.reservedUsd.toFixed(4)} / $${before.spendLimitUsd.toFixed(2)}`);
console.log('');

let failed = 0;

for (const probe of PROBES) {
  const config = jobConfig(probe.job);
  const spec = specOf(config.model);
  const started = Date.now();

  process.stdout.write(`  ${probe.job.padEnd(6)} ${config.model.padEnd(13)} `);

  try {
    const { data, meta } = await callJson({ job: probe.job, ...INPUT[probe.job] });
    const ms = Date.now() - started;

    const keys = Object.keys(data);
    console.log(`OK  ${ms}ms  입력 ${meta.inputTokens} / 출력 ${meta.outputTokens}`);
    console.log(`         ${probe.why}`);
    console.log(`         반환 필드: ${keys.join(', ')}`);

    // The schema is enforced server-side by OpenAI, but check the shape we actually depend on.
    if (probe.job === '분석가') {
      const ok = typeof data.message === 'string' && data.finding && typeof data.question === 'string';
      console.log(`         스키마 준수: ${ok ? '예' : '아니오'}`);
      if (!ok) failed += 1;
    }
    if (probe.job === '전략가') {
      const ok = typeof data.category === 'string' && (data.cadence === 'week' || data.cadence === 'month');
      console.log(`         스키마 준수: ${ok ? '예' : '아니오'}  (${data.category} · ${data.cadence} ${data.frequency}회)`);
      if (!ok) failed += 1;
    }
    if (probe.job === 'assist') {
      const rule = Array.isArray(data.rules) ? data.rules[0] : null;
      const hasWhen = rule && rule.when && Object.values(rule.when).some((value) => value !== null);
      console.log(`         when 채움: ${hasWhen ? '예' : '아니오'}  ${rule ? JSON.stringify(rule.when) : '(규칙 없음)'}`);
      if (!hasWhen) failed += 1;
    }
    console.log(`         파라미터: ${spec.tokenLimitParam}=${config.maxOutputTokens}, temperature ${spec.supportsTemperature ? '전송' : '생략'}, reasoning_effort=${config.reasoningEffort}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${error.message}`);
    console.log('         서버 로그에 OpenAI가 거부한 파라미터가 찍혀 있습니다.');
  }
  console.log('');
}

const after = status();
console.log(`  이번 검증 지출 $${(after.spentUsd - before.spentUsd).toFixed(4)}  ·  누적 $${after.reservedUsd.toFixed(4)} / $${after.spendLimitUsd.toFixed(2)}`);
console.log(`  실패 ${failed}건`);
process.exitCode = failed ? 1 : 0;

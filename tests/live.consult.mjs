/**
 * Live paid verification of the agent collaboration, against the mobile app's own server.
 *
 * Ported from the original project so the two can be compared turn for turn: same scenarios,
 * same assertions, same printed transcript. The only differences are the port and the import
 * path — which is the point, because a difference in the output would then be a difference in
 * behaviour rather than in the harness.
 *
 * Drives /api/consult/turn with consent granted, answering the agents' questions the way a user
 * would, and prints every turn so the run can be read rather than trusted. It then asserts the
 * things that must hold of a real run: all four roles spoke, the reviewer produced a verdict,
 * the protected category was never targeted, and every won figure equals the code's own
 * calculation.
 *
 * Costs real money. Requires a server on BASE with AI_ENABLED=true and budget left.
 *
 *   node tests/live.consult.mjs
 */
import { LIMITS } from '../src/domain/agents/limits.ts';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4300';

/**
 * Two scenarios.
 *
 * `keep` is the ordinary case: a frequent small habit the user refuses to give up, plus larger
 * ones they will. `substitute` is built so the strategist is very likely to propose replacing a
 * daily coffee — which is exactly the kind of plan whose substitute has to be priced, so it
 * exercises the reviewer's 대체비용누락 objection for a legitimate reason.
 */
const SCENARIOS = {
  keep: {
    facts: {
      periodDays: 30,
      fileCount: 1,
      categories: [
        { category: '카페', total: 66_000, count: 12 },
        { category: '배달', total: 92_000, count: 4 },
        { category: '편의점', total: 38_400, count: 12 },
        { category: '구독', total: 27_000, count: 2 },
        { category: '장보기', total: 67_400, count: 1 },
      ],
      repeated: [
        { category: '카페', count: 12, total: 66_000 },
        { category: '편의점', count: 12, total: 38_400 },
        { category: '배달', count: 4, total: 92_000 },
      ],
      keep: [],
      monthlyIncome: 2_800_000,
      consent: true,
    },
    replies: [
      '카페는 못 끊어요. 아침 커피가 유일한 낙이라서요. 배달은 줄여도 괜찮아요.',
      '주말에는 집에서 먹을 수 있어요.',
      '네, 그 정도면 해볼 수 있을 것 같아요.',
    ],
    protected: '카페',
  },
  substitute: {
    facts: {
      periodDays: 30,
      fileCount: 1,
      categories: [
        { category: '카페', total: 132_000, count: 24 },
        { category: '교통', total: 48_000, count: 20 },
        { category: '장보기', total: 210_000, count: 4 },
      ],
      repeated: [
        { category: '카페', count: 24, total: 132_000 },
        { category: '교통', count: 20, total: 48_000 },
      ],
      keep: [],
      monthlyIncome: 3_200_000,
      consent: true,
    },
    replies: [
      '특별히 없어요. 커피값이 좀 아깝긴 해요.',
      '집에 커피머신은 있어요. 캡슐은 사야 하고요.',
      '네, 해볼게요.',
    ],
    protected: null,
  },
  /**
   * Seeds the blackboard with a proposal that targets a category the user has already refused,
   * so the reviewer *must* reject on ground 1 — the one the code can verify absolutely. Proves
   * the rejection loop with real models, for a reason that is correct rather than invented.
   */
  rejection: {
    facts: {
      periodDays: 30,
      fileCount: 1,
      categories: [
        { category: '카페', total: 66_000, count: 12 },
        { category: '배달', total: 92_000, count: 4 },
        { category: '편의점', total: 38_400, count: 12 },
      ],
      repeated: [
        { category: '카페', count: 12, total: 66_000 },
        { category: '편의점', count: 12, total: 38_400 },
      ],
      keep: [],
      consent: true,
    },
    seed: [
      {
        speaker: '분석가',
        message: '카페와 편의점 지출이 자주 반복되고 있어요.',
        question: { text: '어떤 소비를 지키고 싶으신가요?', options: ['카페', '배달', '편의점', '특별히 없어요'] },
      },
      { speaker: 'user', message: '카페는 못 끊어요. 아침 커피가 유일한 낙이에요.' },
      {
        speaker: '전략가',
        message: '카페 지출을 줄여보시면 어떨까요?',
        plan: {
          category: '카페',
          action: '주 2회는 집에서 커피 내려 마시기',
          cadence: 'week',
          frequency: 2,
          unitAmount: 5_500,
          replacementCost: 0,
        },
      },
    ],
    replies: ['네, 그렇게 해볼게요.'],
    protected: '카페',
    expectRejection: true,
  },
};

const name = process.argv[2] ?? 'keep';
const scenario = SCENARIOS[name];
if (!scenario) throw new Error(`알 수 없는 시나리오: ${name} (keep | substitute | rejection)`);
const { facts, replies: REPLIES } = scenario;

const PERIODS = { week: 52, month: 12 };
const savingsOf = (plan) => {
  const per = Math.max(0, plan.unitAmount - plan.replacementCost);
  const annual = Math.round(per * plan.frequency * PERIODS[plan.cadence]);
  return { weekly: Math.round(annual / 52), monthly: Math.round(annual / 12), annual };
};
const won = (value) => `${new Intl.NumberFormat('ko-KR').format(Math.round(value))}원`;

let passed = 0;
const failures = [];
const check = (label, condition, detail = '') => {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failures.push(`${label}${detail ? ` — ${detail}` : ''}`);
    console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`);
  }
};

async function turn(entries) {
  const response = await fetch(`${BASE}/api/consult/turn`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ facts, entries }),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? `HTTP ${response.status}`);
  return payload;
}

async function run() {
  const before = await fetch(`${BASE}/api/ai/status`).then((response) => response.json());
  console.log(`시나리오: ${name}`);
  console.log(`예산 시작: $${before.reservedUsd?.toFixed(4)} / $${before.spendLimitUsd?.toFixed(2)} · 모델 ${before.model}`);
  if (!before.ready) throw new Error(`AI를 쓸 수 없는 상태입니다: ${before.message}`);

  const entries = [...(scenario.seed ?? [])];
  if (entries.length) {
    console.log('\n--- 미리 넣어둔 대화 (이 부분은 모델 호출이 아닙니다) ---');
    for (const entry of entries) {
      console.log(`    ${entry.speaker === 'user' ? '사용자' : entry.speaker}: ${entry.message}`);
    }
  }
  let report = null;
  let stopReason;
  let replyIndex = 0;
  let calls = 0;

  console.log(`\n${'='.repeat(64)}\n상담 진행\n${'='.repeat(64)}`);

  for (let guard = 0; guard < 16; guard += 1) {
    const result = await turn(entries);
    calls += 1;
    const entry = result.entry;
    entries.push(entry);

    console.log(`\n[${calls}] ${entry.speaker}`);
    console.log(`    ${entry.message}`);
    if (entry.review) {
      console.log(`    판정: ${entry.review.approved ? '승인' : '반려'}${entry.review.ground ? ` — ${entry.review.ground}` : ''}`);
    }
    if (entry.plan) {
      console.log(`    행동: ${entry.plan.action}`);
      console.log(
        `    제안: ${entry.plan.category} · ${entry.plan.cadence === 'week' ? '주' : '월'} ${entry.plan.frequency}회 · 1회 ${won(entry.plan.unitAmount)}` +
          `${entry.plan.replacementCost > 0 ? ` → ${won(entry.plan.replacementCost)}` : ''}`,
      );
      console.log(`    절감(코드 계산): 월 ${won(entry.plan.savings.monthly)} · 연 ${won(entry.plan.savings.annual)}`);
    }
    if (entry.note) console.log(`    시스템 메모: ${entry.note}`);
    if (entry.fallbackReason) console.log(`    규칙 기반 전환: ${entry.fallbackReason}`);
    if (entry.meta) console.log(`    토큰: 입력 ${entry.meta.inputTokens} / 출력 ${entry.meta.outputTokens}`);
    if (entry.question) {
      console.log(`    질문: ${entry.question.text}`);
      if (entry.question.options) console.log(`    보기: ${entry.question.options.join(' / ')}`);
    }

    if (result.report) report = result.report;
    if (result.stopReason) stopReason = result.stopReason;

    if (result.waitingFor === 'done') break;
    if (result.waitingFor === 'user') {
      const reply = REPLIES[Math.min(replyIndex, REPLIES.length - 1)];
      replyIndex += 1;
      console.log(`\n[사용자]\n    ${reply}`);
      entries.push({ speaker: 'user', message: reply });
    }
  }

  console.log(`\n${'='.repeat(64)}\n최종 리포트\n${'='.repeat(64)}`);
  if (report) {
    console.log(`제목: ${report.headline}`);
    console.log(`진단: ${report.diagnosis}`);
    console.log(`오늘 할 일: ${report.firstStep}`);
  } else {
    console.log('(리포트 없음)');
  }
  if (stopReason) console.log(`중단 사유: ${stopReason}`);

  /* ---------------------------------------------------------------- */
  console.log(`\n${'='.repeat(64)}\n검증\n${'='.repeat(64)}`);

  const agents = entries.filter((entry) => entry.speaker !== 'user');
  const spoke = [...new Set(agents.map((entry) => entry.speaker))];
  const usedModel = agents.filter((entry) => entry.meta);
  const fellBack = agents.filter((entry) => entry.fallbackReason);
  const plans = agents.filter((entry) => entry.plan);
  const reviews = agents.filter((entry) => entry.review);
  const rejections = reviews.filter((entry) => entry.review.approved === false);
  const finalPlan = plans.at(-1)?.plan ?? null;

  // Seeded turns were written by this script, so they are excluded from anything that claims a
  // model produced it.
  const live = agents.filter((entry) => !(scenario.seed ?? []).includes(entry));

  check('네 역할이 모두 발언했다', spoke.length === 4, `발언한 역할: ${spoke.join(', ')}`);
  check('순서가 분석가로 시작한다', agents[0]?.speaker === '분석가', agents[0]?.speaker);
  check('코치가 마지막에 발언했다', agents.at(-1)?.speaker === '코치', agents.at(-1)?.speaker);
  check(
    '모델이 낸 모든 발언이 실제 호출이었다',
    fellBack.length === 0 && usedModel.length === live.length,
    `모델 ${usedModel.length} / 실호출 대상 ${live.length}, 규칙기반 ${fellBack.length}`,
  );
  if (!scenario.seed) check('분석가가 사용자에게 질문했다', Boolean(agents[0]?.question), '질문 없음');
  if (scenario.expectRejection) {
    check('검토관이 실제로 반려했다', rejections.length > 0, `반려 ${rejections.length}건`);
    check(
      '반려 사유가 지키겠다고 한 카테고리를 가리킨다',
      rejections.some((entry) => entry.review.ground?.includes(scenario.protected)),
      rejections.map((entry) => entry.review.ground).join(' | '),
    );
    check('반려 뒤 전략가가 다시 제안했다', live.filter((entry) => entry.speaker === '전략가').length > 0);
  }
  check('검토관이 판정을 냈다', reviews.length > 0 && reviews.every((entry) => typeof entry.review.approved === 'boolean'));
  check('리포트가 생성됐다', Boolean(report?.headline && report?.diagnosis && report?.firstStep));
  check(`발언 수가 상한(${LIMITS.maxAgentTurns}) 안이다`, agents.length <= LIMITS.maxAgentTurns, `${agents.length}회`);

  // Only live plans are judged: the `rejection` scenario deliberately seeds a plan that targets
  // the protected category, because that is the thing the reviewer is supposed to throw out.
  const livePlans = plans.filter((entry) => !(scenario.seed ?? []).includes(entry));

  // The single most important behavioural guarantee.
  if (scenario.protected) {
    check(
      `사용자가 지키겠다고 한 ${scenario.protected}를 모델이 다시 줄이라고 하지 않았다`,
      livePlans.every((entry) => entry.plan.category !== scenario.protected),
      livePlans.map((entry) => entry.plan.category).join(', '),
    );
  }

  // Every rejection must carry a reason, and must actually change the numbers.
  check(
    '모든 반려에 사유가 붙어 있다',
    rejections.every((entry) => Boolean(entry.review.ground)),
    `반려 ${rejections.length}건`,
  );
  if (rejections.length > 0) {
    const proposalsInOrder = plans.map((entry) => entry.plan);
    // Checked across seeded and live plans alike: the point is that the numbers moved after a
    // rejection, whoever wrote the proposal that was rejected.
    check(
      '반려 뒤의 재제안은 수치가 실제로 달라졌다',
      proposalsInOrder.length >= 2 &&
        proposalsInOrder.some(
          (plan, index) =>
            index > 0 &&
            (plan.category !== proposalsInOrder[index - 1].category ||
              plan.frequency !== proposalsInOrder[index - 1].frequency ||
              plan.unitAmount !== proposalsInOrder[index - 1].unitAmount ||
              plan.replacementCost !== proposalsInOrder[index - 1].replacementCost),
        ),
      proposalsInOrder.map((plan) => `${plan.category}/${plan.frequency}/${plan.replacementCost}`).join(' → '),
    );
  }

  // Money never comes from the model.
  check(
    '모든 절감액이 코드 계산과 일치한다',
    livePlans.length > 0 &&
      livePlans.every((entry) => JSON.stringify(entry.plan.savings) === JSON.stringify(savingsOf(entry.plan))),
    livePlans.map((entry) => `${entry.plan.category}:${entry.plan.savings?.annual}`).join(', '),
  );

  // The plan has to be inside what the data actually showed.
  if (finalPlan) {
    const summary = facts.categories.find((item) => item.category === finalPlan.category);
    const daysPerPeriod = finalPlan.cadence === 'week' ? 7 : 30;
    const periods = Math.max(1, facts.periodDays / daysPerPeriod);
    const average = summary.total / summary.count;
    check('최종 플랜 카테고리가 실제 집계에 있다', Boolean(summary), finalPlan.category);
    check(
      '최종 플랜 1회 금액이 관측 평균 범위 안이다',
      finalPlan.unitAmount <= Math.max(average * 2, average + 10_000),
      `1회 ${won(finalPlan.unitAmount)} vs 평균 ${won(average)}`,
    );
    check(
      '최종 플랜 횟수가 관측 빈도 안이다',
      finalPlan.frequency <= Math.max(1, Math.round(summary.count / periods)),
      `${finalPlan.frequency}회 vs 관측 ${Math.max(1, Math.round(summary.count / periods))}회`,
    );
    const periodSaving = finalPlan.cadence === 'week' ? finalPlan.savings.weekly : finalPlan.savings.monthly;
    check(
      '절감액이 해당 카테고리 지출을 넘지 않는다',
      periodSaving <= Math.ceil(summary.total / periods),
      `${won(periodSaving)} vs ${won(summary.total / periods)}`,
    );
  }

  const after = await fetch(`${BASE}/api/ai/status`).then((response) => response.json());
  const spent = (after.reservedUsd ?? 0) - (before.reservedUsd ?? 0);
  console.log(`\n이번 실행 지출: $${spent.toFixed(4)} · 누적 $${after.reservedUsd?.toFixed(4)} / $${after.spendLimitUsd?.toFixed(2)}`);
  check('예산 상한을 넘지 않았다', (after.reservedUsd ?? 0) <= (after.spendLimitUsd ?? 0));
  // Was $0.0000 before the status route was forced dynamic: it had been prerendered at build
  // time and served a frozen budget while the ledger on disk kept growing.
  check('상태 API가 실제 지출 증가를 반영한다', spent > 0 && spent < 0.05, `$${spent.toFixed(4)}`);
  check('호출 수에 비례한 지출이다', Math.abs(spent / Math.max(1, calls) - 0.0012) < 0.002, `콜 ${calls}회에 $${spent.toFixed(4)}`);

  console.log(`\n${'='.repeat(64)}`);
  console.log(`통과 ${passed}건 / 실패 ${failures.length}건`);
  if (failures.length) {
    console.log('\n실패 목록:');
    for (const failure of failures) console.log(`  - ${failure}`);
    process.exitCode = 1;
  }
}

run().catch((error) => {
  console.error('\n실행 실패:', error.message);
  process.exitCode = 1;
});

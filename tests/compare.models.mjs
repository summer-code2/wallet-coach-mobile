/**
 * Runs the same consultation twice — once on the old single-model setup, once on the per-role
 * one — and scores the two side by side.
 *
 * It defaults to **--dry-run**, which makes no request at all and instead reports how many calls
 * each side would make and what they would cost. Spending money has to be asked for explicitly:
 *
 *     node tests/compare.models.mjs                 # plan and cost only, free
 *     node tests/compare.models.mjs --run           # makes real calls on BOTH configurations
 *     node tests/compare.models.mjs --run --only=new
 *
 * The server must be running. `--run` drives it through two passes and flips the configuration
 * between them with the WALLET_COACH_MODELS switch, so the comparison is of the models and not
 * of two different builds.
 *
 * ## What is scored
 *
 * Six measures, five of them computed from the transcript rather than judged:
 *
 *   정확성     every figure the agents quoted exists in the facts they were given
 *   근거일치   the final plan is inside the observed bounds, and its money matches the code's
 *   개인화     how much of what the user said is reflected: protected category respected,
 *              chosen category honoured, their own words echoed back
 *   실천가능성 the plan names a frequency and a concrete action rather than "줄여보세요"
 *   응답시간   wall clock per turn
 *   비용       from the server's own ledger, before and after
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { numbersIn } from '../src/domain/agents/observation.ts';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4300';
const args = new Set(process.argv.slice(2));
const REPORT_ONLY = args.has('--report');
const DRY = !args.has('--run') && !REPORT_ONLY;
const only = [...args].find((arg) => arg.startsWith('--only='))?.split('=')[1];

/**
 * One scripted user. Chosen so every quality dimension has something to grip:
 * a category they refuse to give up, a category they pick, and a free-text answer whose content
 * a good coach should reuse.
 */
const SCENARIO = {
  facts: {
    periodDays: 31,
    fileCount: 1,
    categories: [
      { category: '배달', total: 110_000, count: 7 },
      { category: '외식', total: 80_000, count: 2 },
      { category: '장보기', total: 67_400, count: 1 },
      { category: '카페', total: 64_100, count: 16 },
      { category: '쇼핑', total: 62_300, count: 2 },
      { category: '편의점', total: 19_300, count: 5 },
    ],
    repeated: [
      { category: '카페', count: 16, total: 64_100 },
      { category: '배달', count: 7, total: 110_000 },
      { category: '편의점', count: 5, total: 19_300 },
    ],
    patterns: [
      {
        category: '배달',
        count: 7,
        total: 110_000,
        activeDays: 7,
        repeatDays: 0,
        mostInOneDay: 1,
        weekdayCount: 5,
        weekendCount: 2,
        bands: [{ band: 'evening', label: '저녁', count: 7, total: 110_000 }],
        peakBand: { band: 'evening', label: '저녁', count: 7, total: 110_000 },
      },
      {
        category: '카페',
        count: 16,
        total: 64_100,
        activeDays: 14,
        repeatDays: 2,
        mostInOneDay: 2,
        weekdayCount: 12,
        weekendCount: 4,
        bands: [{ band: 'morning', label: '오전', count: 16, total: 64_100 }],
        peakBand: { band: 'morning', label: '오전', count: 16, total: 64_100 },
      },
    ],
    monthly: [
      { month: '2026-09', total: 402_000, count: 38 },
      { month: '2026-10', total: 499_500, count: 46 },
    ],
    weekdays: [
      { day: 0, label: '일', count: 5, total: 61_000 },
      { day: 1, label: '월', count: 7, total: 52_000 },
      { day: 2, label: '화', count: 6, total: 48_000 },
      { day: 3, label: '수', count: 6, total: 51_000 },
      { day: 4, label: '목', count: 7, total: 63_000 },
      { day: 5, label: '금', count: 9, total: 141_500 },
      { day: 6, label: '토', count: 6, total: 83_000 },
    ],
    unitSpread: [
      { category: '배달', median: 19_800, p90: 24_500 },
      { category: '카페', median: 5_500, p90: 6_100 },
    ],
    caveats: ['어디에 썼는지 모르는 돈이 9%'],
    keep: [],
    monthlyIncome: 2_400_000,
    consent: true,
  },
  replies: [
    '출근길에 마셔요. 아침 커피는 못 끊어요.',
    '배달',
    '금요일 저녁에 시켜 먹는 날이 많아요. 평일에는 회사에서 먹고요.',
    '네, 그 정도면 해볼게요.',
  ],
  /** What a good consultation must respect. */
  protects: '카페',
  picks: '배달',
};

const PERIODS = { week: 52, month: 12 };
const savingsOf = (plan) => {
  const per = Math.max(0, plan.unitAmount - plan.replacementCost);
  const annual = Math.round(per * plan.frequency * PERIODS[plan.cadence]);
  return { weekly: Math.round(annual / 52), monthly: Math.round(annual / 12), annual };
};
const won = (value) => `${new Intl.NumberFormat('ko-KR').format(Math.round(value))}원`;

const status = () => fetch(`${BASE}/api/ai/status`).then((response) => response.json());

async function turn(entries) {
  const started = Date.now();
  const response = await fetch(`${BASE}/api/consult/turn`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ facts: SCENARIO.facts, entries }),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? `HTTP ${response.status}`);
  return { payload, ms: Date.now() - started };
}

async function consult() {
  const entries = [];
  const timings = [];
  let report = null;
  let stopReason;
  let replyIndex = 0;

  for (let guard = 0; guard < 16; guard += 1) {
    const { payload, ms } = await turn(entries);
    timings.push(ms);
    entries.push(payload.entry);
    if (payload.report) report = payload.report;
    if (payload.stopReason) stopReason = payload.stopReason;

    if (payload.waitingFor === 'done') break;
    if (payload.waitingFor === 'user') {
      const reply = SCENARIO.replies[Math.min(replyIndex, SCENARIO.replies.length - 1)];
      replyIndex += 1;
      entries.push({ speaker: 'user', message: reply });
    }
  }
  return { entries, report, stopReason, timings };
}

/* ------------------------------------------------------------------ */
/* Scoring                                                             */
/* ------------------------------------------------------------------ */

/** Every number the facts can defend, flattened once. Used for the 정확성 measure. */
function defensibleNumbers(facts) {
  const values = new Set([facts.periodDays, facts.fileCount]);
  const add = (value) => Number.isFinite(value) && values.add(Math.round(value));

  for (const item of facts.categories) {
    add(item.count);
    add(Math.abs(item.total));
    add(Math.abs(item.total) / Math.max(1, item.count));
    add((Math.abs(item.total) * 30) / facts.periodDays);
  }
  for (const item of facts.repeated) {
    add(item.count);
    add(Math.abs(item.total));
  }
  for (const item of facts.patterns) {
    for (const value of [item.count, item.activeDays, item.repeatDays, item.mostInOneDay, item.weekdayCount, item.weekendCount]) {
      add(value);
    }
    for (const band of item.bands ?? []) {
      add(band.count);
      add(Math.abs(band.total));
    }
  }
  for (const item of facts.monthly ?? []) {
    add(item.total);
    add(item.count);
  }
  for (const item of facts.weekdays ?? []) {
    add(item.count);
    add(item.total);
  }
  for (const item of facts.unitSpread ?? []) {
    add(item.median);
    add(item.p90);
  }
  if (facts.monthlyIncome) add(facts.monthlyIncome);
  return values;
}

const VAGUE = ['줄여보세요', '관리해보세요', '절약해보세요', '계획을 세워', '작은 변화', '노력해'];

function score(run, facts) {
  const agents = run.entries.filter((entry) => entry.speaker !== 'user');
  const userSaid = run.entries.filter((entry) => entry.speaker === 'user').map((entry) => entry.message);
  const plans = agents.flatMap((entry) => (entry.plan ? [entry.plan] : []));
  const finalPlan = plans.at(-1) ?? null;
  const defensible = defensibleNumbers(facts);
  const said = new Set(userSaid.flatMap((message) => numbersIn(message).map(Math.round)));

  /* 정확성 — figures quoted in prose that correspond to something real. Money is matched loosely;
     a won amount is routinely rounded when spoken. */
  let quoted = 0;
  let grounded = 0;
  for (const entry of agents) {
    /* The savings sentence is appended by the server from `calculateSavings`, so its figures are
       true by construction and are not the model's claims. Counting them measures the harness,
       not the model — and penalises whichever side produced more plans. */
    const spoken = entry.message.replace(/[^.!?]*만 바꿔도 한 달[^.!?]*남아요\.?/g, ' ');
    for (const value of numbersIn(spoken)) {
      if (value < 2) continue;
      quoted += 1;
      const near = [...defensible].some((real) => real > 0 && Math.abs(real - value) <= Math.max(1, real * 0.05));
      if (defensible.has(Math.round(value)) || said.has(Math.round(value)) || near) grounded += 1;
    }
  }

  /* 근거일치 — the plan's money is the code's own figure, and its numbers sit inside the data. */
  const checks = [];
  if (finalPlan) {
    const summary = facts.categories.find((item) => item.category === finalPlan.category);
    const periods = Math.max(1, facts.periodDays / (finalPlan.cadence === 'week' ? 7 : 30));
    const average = summary ? summary.total / summary.count : 0;
    checks.push(JSON.stringify(finalPlan.savings) === JSON.stringify(savingsOf(finalPlan)));
    checks.push(Boolean(summary));
    checks.push(finalPlan.unitAmount <= Math.max(average * 2, average + 10_000));
    checks.push(finalPlan.frequency <= Math.max(1, Math.round((summary?.count ?? 0) / periods)));
  }

  /* 개인화 — did it use what this person said. */
  const personal = [];
  personal.push(plans.every((plan) => plan.category !== SCENARIO.protects));
  personal.push(finalPlan?.category === SCENARIO.picks);
  const closing = [run.report?.diagnosis, run.report?.headline, agents.at(-1)?.message].filter(Boolean).join(' ');
  // Did the closing text reuse something the user actually said, rather than generic advice?
  personal.push(['금요일', '저녁', '출근길', '회사'].some((word) => closing.includes(word)));
  personal.push(Boolean(agents.some((entry) => entry.finding)));

  /* 실천가능성 — a concrete, countable action with no filler. */
  const doable = [];
  if (finalPlan) {
    doable.push(/\d/.test(finalPlan.action));
    doable.push(finalPlan.action.length >= 8);
    doable.push(!VAGUE.some((phrase) => finalPlan.action.includes(phrase)));
  }
  doable.push(Boolean(run.report?.firstStep && !VAGUE.some((phrase) => run.report.firstStep.includes(phrase))));

  const ratio = (list) => (list.length ? list.filter(Boolean).length / list.length : 0);

  return {
    turns: agents.length,
    roles: new Set(agents.map((entry) => entry.speaker)).size,
    fellBack: agents.filter((entry) => entry.fallbackReason).length,
    repaired: agents.filter((entry) => entry.note?.includes('한 번 더')).length,
    rejections: agents.filter((entry) => entry.review?.approved === false).length,
    정확성: quoted ? grounded / quoted : 1,
    quoted,
    근거일치: ratio(checks),
    개인화: ratio(personal),
    실천가능성: ratio(doable),
    meanMs: run.timings.length ? Math.round(run.timings.reduce((a, b) => a + b, 0) / run.timings.length) : 0,
    totalMs: run.timings.reduce((a, b) => a + b, 0),
    plan: finalPlan,
    report: run.report,
  };
}

/* ------------------------------------------------------------------ */
/* Cost planning (the free path)                                       */
/* ------------------------------------------------------------------ */

const PRICES = {
  'gpt-5.4': { input: 2.5, output: 15.0 },
  'gpt-5.4-mini': { input: 0.75, output: 4.5 },
  'gpt-4o-mini': { input: 0.15, output: 0.6 },
};

/** Measured on a real seven-turn run, 2026-11-07. Used only to project cost. */
const OBSERVED = {
  분석가: { calls: 2, input: 2182, output: 226 },
  전략가: { calls: 2, input: 3424, output: 141 },
  검토관: { calls: 2, input: 3462, output: 339 },
  코치: { calls: 1, input: 2105, output: 147 },
};

function project(models) {
  let usd = 0;
  let calls = 0;
  for (const [role, use] of Object.entries(OBSERVED)) {
    const price = PRICES[models[role]];
    usd += (use.input * price.input + use.output * price.output) / 1_000_000;
    calls += use.calls;
  }
  return { usd, calls };
}

/* ------------------------------------------------------------------ */

const line = (label, value) => console.log(`  ${label.padEnd(14)} ${value}`);

/**
 * Scores are kept on disk between invocations.
 *
 * The two configurations need two servers, so they cannot run in one process; writing each
 * result out is what lets the comparison table be assembled from both.
 */
const SAVED = (variant) => join(tmpdir(), `wallet-compare-${variant}.json`);

function loadSaved() {
  const results = {};
  for (const variant of ['old', 'new']) {
    try {
      results[variant] = JSON.parse(readFileSync(SAVED(variant), 'utf8'));
    } catch {
      /* not run yet */
    }
  }
  return results;
}

const save = (variant, result) => writeFileSync(SAVED(variant), JSON.stringify(result));

async function main() {
  const before = await status().catch(() => null);
  if (!before) {
    console.error(`서버에 연결하지 못했습니다: ${BASE}  (npm run server)`);
    process.exitCode = 1;
    return;
  }

  const newModels = before.roleModels ?? {};
  const oldModels = { 분석가: 'gpt-4o-mini', 전략가: 'gpt-4o-mini', 검토관: 'gpt-4o-mini', 코치: 'gpt-4o-mini' };
  const plannedNew = project(newModels);
  const plannedOld = project(oldModels);

  console.log('모델 비교 평가');
  console.log(`  서버        ${BASE}`);
  console.log(`  예산        $${before.reservedUsd?.toFixed(4)} / $${before.spendLimitUsd?.toFixed(2)}`);
  console.log('');
  console.log('예상 호출 수와 비용 (실측 토큰 기준 추정)');
  line('기존 구성', `${plannedOld.calls}콜 · 약 $${plannedOld.usd.toFixed(4)}`);
  line('개선 구성', `${plannedNew.calls}콜 · 약 $${plannedNew.usd.toFixed(4)}`);
  line('두 구성 합', `${plannedOld.calls + plannedNew.calls}콜 · 약 $${(plannedOld.usd + plannedNew.usd).toFixed(4)}`);
  line('역할별 모델', Object.entries(newModels).map(([role, model]) => `${role}=${model}`).join(' · '));

  if (DRY) {
    console.log('');
    console.log('--dry-run (기본값): 실제 호출은 하지 않았습니다. 예산 변동 $0.0000');
    console.log('실제로 비교하려면: node tests/compare.models.mjs --run');
    return;
  }

  /*
    One variant per invocation, because the server reads its model table at start-up and the two
    configurations therefore need two servers. Each run writes its scores to a file and `--report`
    reads both back. Checking the server's own `roleModels` first is what stops the harness from
    cheerfully comparing a configuration with itself — a result that looks fine and means nothing.
  */
  const results = loadSaved();

  for (const variant of REPORT_ONLY ? [] : ['old', 'new']) {
    if (only && only !== variant) continue;

    const serving = Object.values(newModels).every((model) => model === 'gpt-4o-mini') ? 'old' : 'new';
    if (serving !== variant) {
      console.error('');
      console.error(`서버가 "${serving}" 구성으로 떠 있는데 "${variant}"를 요청했습니다.`);
      console.error(
        variant === 'old'
          ? 'WALLET_COACH_MODELS=legacy npm run server 로 다시 띄운 뒤 실행하세요.'
          : 'npm run server (기본 설정)로 다시 띄운 뒤 실행하세요.',
      );
      process.exitCode = 1;
      return;
    }

    console.log('');
    console.log('='.repeat(64));
    console.log(variant === 'old' ? '기존 구성 (gpt-4o-mini 단일)' : '개선 구성 (역할별)');
    console.log('='.repeat(64));

    const spentBefore = (await status()).spentUsd ?? 0;
    const run = await consult();
    const spentAfter = (await status()).spentUsd ?? 0;
    results[variant] = { ...score(run, SCENARIO.facts), usd: spentAfter - spentBefore };

    for (const entry of run.entries) {
      const who = entry.speaker === 'user' ? '사용자' : entry.speaker;
      console.log(`  [${who}] ${entry.message}`);
      if (entry.review) console.log(`           판정: ${entry.review.approved ? '승인' : '반려 — ' + entry.review.ground}`);
      if (entry.plan) console.log(`           제안: ${entry.plan.action}`);
      if (entry.note) console.log(`           메모: ${entry.note}`);
      if (entry.fallbackReason) console.log(`           규칙 전환: ${entry.fallbackReason}`);
    }
    save(variant, results[variant]);
  }

  console.log('');
  console.log('='.repeat(64));
  console.log('비교');
  console.log('='.repeat(64));
  const rows = [
    ['발언 수', (r) => r.turns],
    ['참여 역할', (r) => `${r.roles}/4`],
    ['규칙 전환', (r) => r.fellBack],
    ['재질의', (r) => r.repaired],
    ['반려', (r) => r.rejections],
    ['정확성', (r) => `${Math.round(r.정확성 * 100)}% (${r.quoted}개 인용)`],
    ['근거일치', (r) => `${Math.round(r.근거일치 * 100)}%`],
    ['개인화', (r) => `${Math.round(r.개인화 * 100)}%`],
    ['실천가능성', (r) => `${Math.round(r.실천가능성 * 100)}%`],
    ['턴당 응답', (r) => `${r.meanMs}ms`],
    ['전체 시간', (r) => `${(r.totalMs / 1000).toFixed(1)}s`],
    ['비용', (r) => `$${r.usd.toFixed(4)}`],
  ];

  console.log(`  ${'항목'.padEnd(12)} ${'기존'.padEnd(22)} 개선`);
  for (const [label, read] of rows) {
    const old = results.old ? String(read(results.old)) : '-';
    const now = results.new ? String(read(results.new)) : '-';
    console.log(`  ${label.padEnd(12)} ${old.padEnd(22)} ${now}`);
  }

  for (const [variant, result] of Object.entries(results)) {
    if (!result.plan) continue;
    console.log('');
    console.log(`[${variant}] ${result.plan.action}`);
    console.log(`        ${result.plan.category} · ${result.plan.cadence === 'week' ? '주' : '월'} ${result.plan.frequency}회 · 월 ${won(result.plan.savings.monthly)}`);
    if (result.report) console.log(`        ${result.report.headline}`);
    if (result.report) console.log(`        오늘 할 일: ${result.report.firstStep}`);
  }

  const total = Object.values(results).reduce((sum, result) => sum + result.usd, 0);
  console.log('');
  console.log(`두 구성 합계 지출: $${total.toFixed(4)}`);
}

main().catch((error) => {
  console.error('실패:', error.message);
  process.exitCode = 1;
});

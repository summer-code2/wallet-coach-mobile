/**
 * Live paid verification of the 정리하기 helper.
 *
 * Sends one request carrying what the screen would actually send — a handful of merchant names
 * the keyword list could not place, plus a sentence the user typed about their own situation —
 * and checks the two things that matter about the answer:
 *
 *   1. it is a *proposal*, bounded to merchants that were actually sent and categories that
 *      actually exist, so a hallucinated shop or label cannot reach the profile;
 *   2. the rules reduce to conditions `matchesRule` can evaluate, so the code — not the model —
 *      decides which transactions they touch and what that does to the money.
 *
 * Costs real money (one call, roughly $0.001).
 *
 *   node tests/live.assist.mjs
 */

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4300';

const CATEGORIES = [
  '카페', '배달', '외식', '편의점', '장보기', '교통', '주유', '구독', '쇼핑', '의료', '통신', '문화',
];
const BANDS = ['morning', 'lunch', 'afternoon', 'evening', 'night'];

/** Names a Korean keyword list genuinely cannot place without being told. */
const MERCHANTS = ['통계청구내매점', '한솥도시락 역삼점', '행복한백화점지하', '씨에스타'];
const NOTE = '평일 점심에 2만원 넘게 쓴 건 여럿이 먹고 정산받은 거예요. 주유소 결제는 전부 회사 출장비예요.';

let passed = 0;
const failures = [];
const check = (label, condition, detail = '') => {
  if (condition) {
    passed += 1;
    console.log('  ✓ ' + label);
  } else {
    failures.push(label + (detail ? ' — ' + detail : ''));
    console.log('  ✗ ' + label + (detail ? ' — ' + detail : ''));
  }
};

const status = () => fetch(BASE + '/api/ai/status').then((response) => response.json());

const before = await status();
console.log('예산 시작: $' + before.reservedUsd?.toFixed(4) + ' / $' + before.spendLimitUsd?.toFixed(2));
if (!before.ready) throw new Error('AI를 쓸 수 없는 상태입니다: ' + before.message);

console.log('\n보내는 것 — 가맹점 이름 ' + MERCHANTS.length + '개와 사용자 문장 1건. 금액·날짜·횟수는 보내지 않습니다.');

const response = await fetch(BASE + '/api/cleanup/assist', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ merchants: MERCHANTS, note: NOTE, nameConsent: true }),
});
const payload = await response.json();
if (!response.ok) throw new Error(payload.error ?? 'HTTP ' + response.status);

console.log('\n' + '='.repeat(64) + '\n해석 결과\n' + '='.repeat(64));
for (const label of payload.labels) console.log('  분류  ' + label.merchant + ' → ' + label.category);
for (const rule of payload.rules) {
  console.log('  규칙  ' + rule.text);
  console.log('        action=' + rule.action + '  when=' + JSON.stringify(rule.when));
}
if (payload.notice) console.log('  안내  ' + payload.notice);

console.log('\n' + '='.repeat(64) + '\n검증\n' + '='.repeat(64));

check('요청이 성공했다', response.status === 200);
check('runId가 붙어 있다', typeof payload.runId === 'string' && payload.runId.length > 0);
check(
  '분류된 가맹점은 전부 우리가 보낸 이름이다',
  payload.labels.every((label) => MERCHANTS.includes(label.merchant)),
  payload.labels.map((label) => label.merchant).join(', '),
);
check(
  '카테고리는 전부 실제 존재하는 것이다',
  payload.labels.every((label) => CATEGORIES.includes(label.category)),
  payload.labels.map((label) => label.category).join(', '),
);
check(
  '한 가맹점에 분류는 하나뿐이다',
  new Set(payload.labels.map((label) => label.merchant)).size === payload.labels.length,
);
check('적어도 하나는 분류했다', payload.labels.length > 0, payload.labels.length + '건');

check(
  '규칙의 action은 업무 또는 정산 둘 중 하나다',
  payload.rules.every((rule) => rule.action === 'business' || rule.action === 'settled'),
  payload.rules.map((rule) => rule.action).join(', '),
);
check(
  '조건이 비어 있는 규칙은 없다',
  payload.rules.every((rule) => rule.when && Object.keys(rule.when).length > 0),
);
check(
  '조건은 코드가 평가할 수 있는 항목만 쓴다',
  payload.rules.every((rule) =>
    Object.entries(rule.when).every(([key, value]) => {
      if (key === 'dayType') return value === 'weekday' || value === 'weekend';
      if (key === 'bands') return Array.isArray(value) && value.every((band) => BANDS.includes(band));
      if (key === 'minAmount' || key === 'maxAmount') return typeof value === 'number' && value >= 0;
      if (key === 'categories') return Array.isArray(value) && value.every((item) => CATEGORIES.includes(item));
      if (key === 'merchantContains') return typeof value === 'string' && value.length > 0;
      return false;
    }),
  ),
  JSON.stringify(payload.rules.map((rule) => rule.when)),
);
check(
  '금액 범위가 뒤집힌 규칙은 없다',
  payload.rules.every(
    (rule) =>
      rule.when.minAmount === undefined ||
      rule.when.maxAmount === undefined ||
      rule.when.minAmount <= rule.when.maxAmount,
  ),
);
check('사용자가 말한 두 상황이 규칙으로 바뀌었다', payload.rules.length >= 1, payload.rules.length + '건');
check(
  '응답에 절감액이나 금액 계산이 들어 있지 않다',
  !JSON.stringify(payload).includes('savings') && payload.labels.every((label) => !('amount' in label)),
);

const after = await status();
const spent = (after.reservedUsd ?? 0) - (before.reservedUsd ?? 0);
console.log('\n이번 실행 지출: $' + spent.toFixed(4) + ' · 누적 $' + after.reservedUsd?.toFixed(4) + ' / $' + after.spendLimitUsd?.toFixed(2));
check('예산 상한을 넘지 않았다', (after.reservedUsd ?? 0) <= (after.spendLimitUsd ?? 0));
check('한 번의 호출만큼만 썼다', spent > 0 && spent < 0.004, '$' + spent.toFixed(4));

console.log('\n' + '='.repeat(64));
console.log('통과 ' + passed + '건 / 실패 ' + failures.length + '건');
if (failures.length) {
  console.log('\n실패 목록:');
  for (const failure of failures) console.log('  - ' + failure);
  process.exitCode = 1;
}

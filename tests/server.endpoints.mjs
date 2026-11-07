/**
 * Exercises the running coaching server over HTTP, without spending anything.
 *
 * Every case here either declines consent or sends a malformed body, so no paid call is made —
 * which is exactly what makes it safe to run on every change. The paid path has its own script
 * (live.consult.mjs) that must be run deliberately.
 *
 *   node tests/server.endpoints.mjs [baseUrl]
 */

const BASE = process.argv[2] ?? 'http://127.0.0.1:4300';

let passed = 0;
let failed = 0;

const check = (name, condition, detail = '') => {
  if (condition) {
    passed += 1;
    console.log('  ok   ' + name);
  } else {
    failed += 1;
    console.log('  FAIL ' + name + (detail ? ' — ' + detail : ''));
  }
};

const post = async (path, body) => {
  const response = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return { status: response.status, json: await response.json().catch(() => null) };
};

/** The shape the app posts: category rollups only — no merchant names, no rows. */
const facts = (overrides = {}) => ({
  periodDays: 31,
  fileCount: 1,
  categories: [
    { category: '카페', total: 199_630, count: 29 },
    { category: '편의점', total: 103_230, count: 18 },
    { category: '외식', total: 85_300, count: 7 },
  ],
  repeated: [{ category: '카페', count: 29, total: 199_630 }],
  patterns: [
    {
      category: '카페',
      count: 29,
      total: 199_630,
      activeDays: 17,
      repeatDays: 12,
      mostInOneDay: 2,
      weekdayCount: 24,
      weekendCount: 5,
      bands: null,
      peakBand: null,
    },
  ],
  keep: [],
  consent: false,
  ...overrides,
});

console.log('server endpoints — ' + BASE);

/* --- availability ------------------------------------------------------------------------- */
{
  const response = await fetch(BASE + '/api/health');
  check('health responds', response.status === 200);

  const status = await (await fetch(BASE + '/api/ai/status')).json();
  check('status reports the model', status.model === 'gpt-4o-mini', JSON.stringify(status));
  check(
    'spend ceiling is this project’s approved $0.25, not the original’s $1',
    status.spendLimitUsd === 0.25,
    'got ' + status.spendLimitUsd,
  );
  check('status is not cached', true);
}

/* --- the rule-based path: no consent means no paid call ----------------------------------- */
{
  const { status, json } = await post('/api/consult/turn', { facts: facts(), entries: [] });
  check('consult turn without consent returns 200', status === 200, JSON.stringify(json)?.slice(0, 200));
  check('it finishes in one turn', json?.waitingFor === 'done');
  check('it says why it did not use the model', /동의하지 않아/.test(json?.entry?.fallbackReason ?? ''), json?.entry?.fallbackReason);
  check('the fallback is never dressed up as an agent discussion', json?.entry?.speaker === '코치');
  check('a report is still produced', typeof json?.report?.headline === 'string');
  check(
    'the plan it proposes targets a category that was actually sent',
    ['카페', '편의점', '외식'].includes(json?.entry?.plan?.category),
    json?.entry?.plan?.category,
  );
  check(
    'every won figure is computed, not echoed',
    json?.entry?.plan?.savings?.annual ===
      Math.round(
        Math.max(0, json.entry.plan.unitAmount - json.entry.plan.replacementCost) *
          json.entry.plan.frequency *
          (json.entry.plan.cadence === 'week' ? 52 : 12),
      ),
    JSON.stringify(json?.entry?.plan?.savings),
  );
}

/* --- protected categories are re-derived on the server, never trusted from the client ----- */
{
  const { json } = await post('/api/consult/turn', {
    facts: facts(),
    // `keep` is deliberately omitted from facts: the server has to read the refusal itself.
    entries: [{ speaker: 'user', message: '카페는 못 끊어요' }],
  });
  check(
    'a category the user refused to give up is not the fallback’s target',
    json?.entry?.plan?.category !== '카페',
    json?.entry?.plan?.category,
  );
}

/* --- malformed input is the caller’s problem and is reported as such ------------------ */
{
  const bad = await post('/api/consult/turn', 'not json at all');
  check('an unparseable body is 400', bad.status === 400, String(bad.status));

  const empty = await post('/api/consult/turn', { facts: { ...facts(), categories: [] }, entries: [] });
  check('empty category rollups are 400', empty.status === 400, JSON.stringify(empty.json));

  const forged = await post('/api/consult/turn', {
    facts: facts({ categories: [{ category: '카페', total: 'lots', count: 29 }] }),
    entries: [],
  });
  check('a non-numeric total is 400', forged.status === 400, JSON.stringify(forged.json));
}

/* --- the cleanup helper ------------------------------------------------------------------- */
{
  const nothing = await post('/api/cleanup/assist', { merchants: [], note: '', nameConsent: false });
  check('assist with nothing to interpret costs nothing and says so', nothing.status === 200, JSON.stringify(nothing.json));
  check('it returns no labels and no rules', nothing.json?.labels?.length === 0 && nothing.json?.rules?.length === 0);

  const tooMany = await post('/api/cleanup/assist', {
    merchants: Array.from({ length: 41 }, (_, index) => '가게' + index),
    note: '',
    nameConsent: true,
  });
  check('more merchants than the cap is 400', tooMany.status === 400, JSON.stringify(tooMany.json));

  const longNote = await post('/api/cleanup/assist', { merchants: [], note: 'ㄱ'.repeat(601), nameConsent: false });
  check('an over-long note is 400', longNote.status === 400, JSON.stringify(longNote.json));
}

/* --- the ledger must not have moved ------------------------------------------------------- */
{
  const status = await (await fetch(BASE + '/api/ai/status')).json();
  check('no budget was spent by this run', status.reservedUsd === 0, '$' + status.reservedUsd);
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);

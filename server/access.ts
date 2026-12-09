import { GLOBAL, codeScope, isDurableLedger, readLedger, recordCodeSpend } from './ledger';
import { json, preflight } from './routes';

/**
 * Who is allowed to spend, and how much of it each person gets.
 *
 * The local server has never needed this and still does not: it binds to a LAN the operator
 * controls, and a login guarding that is theatre. The deployed server is a different thing
 * entirely — it is on the open internet with a real OpenAI key behind it, and the $5 ceiling in
 * `ai/provider.ts` is a ceiling on the *whole project*, so without something here the first
 * person to find the URL could spend the lot and the testers would get an app that silently
 * degrades to its rule-based fallback.
 *
 * So: an invite code per tester, and a second, much smaller ceiling per code.
 */

export class AccessError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/**
 * The codes that work, from `ACCESS_CODES` (comma-separated).
 *
 * Deliberately a list in the environment rather than a user table: there is no account here, no
 * password to reset and nothing stored about a tester, so a table would be a database holding
 * nothing but the fact that somebody was invited. Revoking an invite is removing a string and
 * redeploying.
 *
 * Codes must be long and random — see `tools/make-codes.mjs`. They are the only thing between
 * the key and the internet, and nothing here rate-limits a guess, so their length is the whole
 * defence. Short, guessable codes would make this check decorative.
 */
function configuredCodes(): string[] {
  return (process.env.ACCESS_CODES ?? '')
    .split(',')
    .map((code) => code.trim())
    .filter((code) => code.length > 0);
}

/**
 * What one tester may spend, from `ACCESS_CODE_LIMIT_USD`.
 *
 * At roughly $0.04 for a full four-role consultation and $0.086 to read a long screenshot, the
 * default is about four or five complete run-throughs of the app — enough to form an opinion,
 * not enough for one person to exhaust the project.
 */
function perCodeLimitUsd(): number {
  const raw = Number(process.env.ACCESS_CODE_LIMIT_USD ?? '0.6');
  return Number.isFinite(raw) && raw > 0 ? raw : 0.6;
}

function presentedCode(request: Request): string {
  const header = request.headers.get('authorization') ?? '';
  const bearer = /^Bearer\s+(.+)$/i.exec(header)?.[1]?.trim();
  if (bearer) return bearer;
  /* Also accepted in the query string, so an invite can be a single tappable link. */
  return new URL(request.url).searchParams.get('code')?.trim() ?? '';
}

/**
 * Is the deployment open to anyone, with no invite code at all?
 *
 * `OPEN_ACCESS=true` is the owner's deliberate choice for the class presentation: classmates and
 * graders should be able to try the AI consultation from the bare address. A request that still
 * carries a valid code is charged to that code as before; one without is charged to a scope per
 * caller address, and throttled by `throttleOpen` below.
 */
export function isOpenAccess(): boolean {
  return process.env.OPEN_ACCESS === 'true';
}

function callerAddress(request: Request): string {
  const header =
    request.headers.get('cf-connecting-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0] ??
    request.headers.get('x-real-ip') ??
    '';
  return header.trim() || 'unknown';
}

/** Paid requests one address may make per window, from `OPEN_ACCESS_HOURLY_LIMIT` (default 12). */
function openHourlyLimit(): number {
  const raw = Number(process.env.OPEN_ACCESS_HOURLY_LIMIT ?? '12');
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 12;
}

const WINDOW_MS = 60 * 60 * 1000;
const openCalls = new Map<string, number[]>();

/**
 * A per-address throttle for open access.
 *
 * Kept in memory, so it is per server instance and forgets on a cold start — named plainly: it
 * stops one person looping requests at the address, not a determined abuser spread across many
 * addresses. The hard limit on money is the OpenAI project's own spending cap.
 */
export function throttleOpen(scope: string, now = Date.now()): void {
  const recent = (openCalls.get(scope) ?? []).filter((at) => now - at < WINDOW_MS);
  if (recent.length >= openHourlyLimit()) {
    openCalls.set(scope, recent);
    throw new AccessError('AI 상담을 짧은 시간에 너무 많이 썼어요. 한 시간쯤 뒤에 다시 해 주세요.', 429);
  }
  recent.push(now);
  openCalls.set(scope, recent);
  if (openCalls.size > 5000) openCalls.clear();
}

export function requireAccess(request: Request): string {
  const configured = configuredCodes();
  const presentedEarly = presentedCode(request);
  if (presentedEarly && configured.includes(presentedEarly)) return presentedEarly;
  if (isOpenAccess()) return `open:${callerAddress(request)}`;
  if (configured.length === 0) {
    /* Better to be visibly closed than quietly open: a deployment that forgot `ACCESS_CODES`
       would otherwise be an unauthenticated server in front of a paid key. */
    throw new AccessError('초대 코드가 설정되지 않았습니다. 서버 설정을 확인해 주세요.', 503);
  }
  const presented = presentedCode(request);
  if (!presented || !configured.includes(presented)) {
    throw new AccessError('초대 코드가 필요합니다.', 401);
  }
  return presented;
}

/** Refuses before the call rather than after, so nobody's last request is the one that overruns. */
async function requireCodeBudget(code: string): Promise<void> {
  const limit = perCodeLimitUsd();
  const { spentUsd } = await readLedger(codeScope(code));
  if (spentUsd >= limit) {
    throw new AccessError(
      `이 코드로 쓸 수 있는 AI 금액($${limit.toFixed(2)})을 다 썼어요. 만든 사람에게 말해 주세요.`,
      402,
    );
  }
}

/**
 * Attributes what a request cost to the code that made it.
 *
 * Measured by differencing the global settled total across the handler, which is a deliberate
 * approximation and worth naming: the provider's ledger counts dollars, not callers, and
 * threading a caller identity down through four agent roles and the vision path would mean
 * touching every one of them. With a handful of testers the figures are right; two requests
 * genuinely overlapping would cross-attribute between those two codes, while the *total*
 * attributed still equals the total spent. The hard stop that protects the account is the
 * global ceiling, which is exact — this one shares out the allowance fairly, and fairness is
 * allowed to be approximate.
 */
async function chargedToCode(code: string, run: () => Promise<Response>): Promise<Response> {
  const before = (await readLedger(GLOBAL)).spentUsd;
  try {
    return await run();
  } finally {
    try {
      const after = (await readLedger(GLOBAL)).spentUsd;
      await recordCodeSpend(code, Math.max(0, after - before));
    } catch {
      /* Must never mask the handler's own outcome. */
    }
  }
}

let warnedAboutMetering = false;

/**
 * Is this deployment counting its own spend?
 *
 * With no Upstash credentials the ledger falls back to memory: every cold start forgets the
 * running total, so neither the project's $5 ceiling nor a tester's allowance means anything.
 * Serving anyway would be pretending to have a cap, so by default this refuses.
 *
 * `ALLOW_UNMETERED_SPEND=true` is the deliberate way out, and it is deliberately awkward: it
 * says the operator has put the limit somewhere else — a hard monthly cap on the OpenAI project
 * itself — and accepts what that costs. What it costs is the per-tester allowance, which simply
 * cannot exist without somewhere to keep a running total: one tester can then use the whole
 * budget. Invite codes still apply, because those are a list in the environment and need no
 * storage at all.
 */
function spendIsMetered(): boolean {
  if (isDurableLedger()) return true;

  if (process.env.ALLOW_UNMETERED_SPEND === 'true') {
    if (!warnedAboutMetering) {
      warnedAboutMetering = true;
      console.warn(
        '[access] 지출 기록 저장소 없이 실행 중입니다. 1인당 한도는 적용되지 않고, ' +
          '지출 상한은 OpenAI 계정 쪽 한도에만 의존합니다.',
      );
    }
    return false;
  }

  throw new AccessError('지출 기록 저장소가 설정되지 않았습니다. 서버 설정을 확인해 주세요.', 503);
}

/**
 * Wraps a handler in everything the deployed build needs and the local one does not.
 *
 * The invite code is checked whatever the metering situation; the allowance only when there is
 * somewhere to count it. Charging an unmetered request to a code that is never read back would
 * be bookkeeping for its own sake, and worse, it would make the figures look enforced.
 */
export function guarded(
  handler: (request: Request) => Promise<Response>,
  options: { paid: boolean } = { paid: true },
): (request: Request) => Promise<Response> {
  return async (request: Request) => {
    if (request.method === 'OPTIONS') return preflight();
    try {
      const metered = spendIsMetered();
      const code = requireAccess(request);
      if (options.paid && code.startsWith('open:')) throttleOpen(code);
      if (!options.paid || !metered) return await handler(request);
      await requireCodeBudget(code);
      return await chargedToCode(code, () => handler(request));
    } catch (error) {
      if (error instanceof AccessError) return json(error.status, { error: error.message });
      console.error('[access]', error);
      return json(503, { error: '서버 설정을 확인해야 합니다.' });
    }
  };
}

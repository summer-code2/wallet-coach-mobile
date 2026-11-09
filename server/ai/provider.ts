import { closeSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { actualUsd, jobConfig, JOBS, specOf, worstCaseUsd, type Job, type ModelKey } from './models';
import { compact, schemaPromptLine, SCHEMAS, toLegacyShape } from './schemas';

export type { AiMeta } from '../../src/domain/agents/types';
import type { AiMeta } from '../../src/domain/agents/types';

/**
 * The ceiling approved for *this* project, in code so an edited .env cannot raise it.
 *
 * $1.00, raised from $0.25 by the account owner on 2026-11-08 after $0.25 stopped being enough
 * to do the thing the app is for. Reading one long screenshot costs about $0.086 — eight
 * slices — and once the consultation and this session's verification had taken their share
 * there was $0.085 left, so an import was refused by a tenth of a cent. A ceiling that blocks
 * a single ordinary use of the feature is not protecting anyone.
 *
 * It is still deliberately far below the account balance, because the thing this guards against
 * is not deliberate spending: it is a loop. A bug in this project once fired 205 requests in ten
 * seconds, and the only reason that was free is that the server was unreachable at the time.
 * This number is what stands between the next such bug and the whole balance. Raising it is the
 * owner's decision and theirs alone — hence the constant rather than an env var, which is why
 * `spendLimit()` lets the environment lower this and never raise it.
 *
 * Note also that two projects bill the same OpenAI account from two separate ledgers, and
 * neither file knows about the other: /root/wallet-coach keeps its own.
 *
 * At gpt-5.4's $15 per 1M output tokens, reserving the worst case for one 1,800-token call is
 * $0.027, so reservations are **settled against real usage** (see `settle`) rather than standing
 * forever — otherwise a single consultation would hold most of this ceiling without spending it.
 */
/*
  Raised 1.00 → 5.00 at the owner's explicit request (2026-11-09), which is the only way this
  number is allowed to move. What it buys: at roughly $0.04 for a full four-role consultation,
  $1.00 was about twenty of them, and the ceiling had been reached twice — each time the app
  degraded silently to the single rule-based turn, which is indistinguishable from the feature
  being broken. $5.00 is a few hundred consultations.

  What it costs is unchanged in kind and five times in size: this is the stop on a runaway loop,
  not a spending plan. The 205-requests-in-ten-seconds bug below would now be able to burn $5
  before the ledger closed the door.
*/
export const HARD_LIMIT_USD = 5.0;

/**
 * Where the running total is kept.
 *
 * The caller pins this to an absolute path inside server/ at start-up (see server/index.ts). The
 * relative fallback is only reached if someone imports this module directly, and it still lands
 * under whatever directory they ran it from rather than anywhere near the original project.
 */
const budgetFile = () => resolve(process.env.AI_BUDGET_FILE || '.data/ai-budget.json');

function spendLimit(): number {
  const raw = process.env.AI_SPEND_LIMIT_USD;
  if (raw !== undefined && (!raw.trim() || !Number.isFinite(Number(raw)) || Number(raw) <= 0)) {
    throw new Error('AI 예산 설정이 올바르지 않습니다.');
  }
  // An env value can only lower the ceiling, never raise it above the approved figure.
  return Math.min(Number(raw ?? HARD_LIMIT_USD), HARD_LIMIT_USD);
}

/* ------------------------------------------------------------------ */
/* The ledger                                                          */
/* ------------------------------------------------------------------ */

/**
 * `committedUsd` is what the cap is checked against: settled spend plus whatever is reserved for
 * calls currently in flight. `spentUsd` is the part that actually happened, which is what the
 * status screen reports. Keeping both is what lets a reservation be released without losing the
 * record of what a call cost.
 */
export type Ledger = { version: 2; committedUsd: number; spentUsd: number; calls: number };

const EMPTY: Ledger = { version: 2, committedUsd: 0, spentUsd: 0, calls: 0 };

const sane = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

function readLedger(file: string): Ledger {
  let raw: string;
  try {
    raw = readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { ...EMPTY };
    // A damaged ledger must block calls rather than silently bypass the spend cap.
    throw new Error('AI 예산 기록을 확인할 수 없습니다.');
  }

  let value: Record<string, unknown>;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error('AI 예산 기록을 확인할 수 없습니다.');
  }

  /* v1 held a single never-refunded `reservedUsd`. Everything it recorded was spent as far as
     anyone can now tell, so it migrates to both counters rather than being discarded. */
  if (value.version === 1 && sane(value.reservedUsd)) {
    return { version: 2, committedUsd: value.reservedUsd, spentUsd: value.reservedUsd, calls: 0 };
  }
  if (value.version === 2 && sane(value.committedUsd) && sane(value.spentUsd) && sane(value.calls)) {
    return { version: 2, committedUsd: value.committedUsd, spentUsd: value.spentUsd, calls: value.calls };
  }
  throw new Error('AI 예산 기록을 확인할 수 없습니다.');
}

/**
 * Applies a change to the ledger under an exclusive lock.
 *
 * The lock file plus write-to-temp-then-rename is what makes a concurrent turn safe: two requests
 * can arrive at once and neither can read-modify-write over the other.
 */
function withLedger<T>(change: (current: Ledger) => { next: Ledger; result: T }): T {
  const file = budgetFile();
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });

  let lock: number;
  try {
    lock = openSync(`${file}.lock`, 'wx', 0o600);
  } catch {
    throw new Error('AI 예산 기록이 사용 중입니다. 잠시 후 다시 시도해 주세요.');
  }

  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    const { next, result } = change(readLedger(file));
    writeFileSync(temporary, JSON.stringify(next), { mode: 0o600, flag: 'wx' });
    renameSync(temporary, file);
    return result;
  } finally {
    try {
      unlinkSync(temporary);
    } catch {
      /* nothing was written on the failure path */
    }
    closeSync(lock);
    unlinkSync(`${file}.lock`);
  }
}

/** Reserves the worst case before the request goes out. Throws when that would breach the cap. */
function reserve(costUsd: number): number {
  return withLedger((current) => {
    const committedUsd = current.committedUsd + costUsd;
    if (committedUsd > spendLimit()) throw new Error('AI 사용 예산 한도에 도달했습니다.');
    return { next: { ...current, committedUsd }, result: costUsd };
  });
}

/**
 * Replaces a reservation with what the call actually cost.
 *
 * Called on **every** outcome, success or failure. On failure `spent` is 0 for a call that never
 * reached the model, and the measured cost when the model answered but we rejected its answer —
 * that one really was billed. Without this the ledger would keep reserving worst cases and the
 * budget would run out at roughly a fifth of the calls it can actually pay for.
 */
function settle(reserved: number, spent: number) {
  try {
    withLedger((current) => ({
      next: {
        ...current,
        committedUsd: Math.max(0, current.committedUsd - reserved + spent),
        spentUsd: current.spentUsd + spent,
        calls: current.calls + (spent > 0 ? 1 : 0),
      },
      result: undefined,
    }));
  } catch {
    /* A failure to release leaves the reservation standing, which errs toward stopping early.
       It must never mask the original error the caller is already handling. */
  }
}

/* ------------------------------------------------------------------ */
/* Status                                                              */
/* ------------------------------------------------------------------ */

export function getAiStatus() {
  const enabled = process.env.AI_ENABLED === 'true';
  const configured = Boolean(process.env.OPENAI_API_KEY?.trim());

  /** What the app shows when it names "the model": the one that writes the final report. */
  const headline = jobConfig('코치').model;
  const roleModels = Object.fromEntries(
    (Object.keys(JOBS) as Job[]).map((job) => [job, jobConfig(job).model]),
  ) as Record<Job, ModelKey>;

  try {
    const spendLimitUsd = spendLimit();
    const ledger = readLedger(budgetFile());
    const ready = enabled && configured && ledger.committedUsd < spendLimitUsd;
    return {
      enabled,
      configured,
      model: headline,
      roleModels,
      spendLimitUsd,
      /* Kept under the old name because the app and its tests read it; it is now settled spend
         plus live reservations, which is the number the cap is actually checked against. */
      reservedUsd: ledger.committedUsd,
      spentUsd: ledger.spentUsd,
      calls: ledger.calls,
      ready,
      message: ready
        ? 'AI 코칭을 사용할 수 있습니다. 외부 전송 동의가 필요합니다.'
        : 'AI가 비활성화되었거나 키 또는 예산 한도를 확인해야 합니다.',
    };
  } catch {
    return {
      enabled,
      configured,
      model: headline,
      roleModels,
      spendLimitUsd: null,
      reservedUsd: null,
      spentUsd: null,
      calls: null,
      ready: false,
      message: 'AI 예산 설정 또는 기록을 확인해야 합니다.',
    };
  }
}

/* ------------------------------------------------------------------ */
/* The call                                                            */
/* ------------------------------------------------------------------ */

/**
 * The ledger primitives, exposed for tests.
 *
 * `reserve` and `settle` are the whole budget guard and they are impossible to exercise through
 * `callJson` without making a paid request. Named `__test` so it is obvious at every call site
 * that this is not part of the module's real surface.
 */
export const __test = { reserve, settle };

/**
 * The budget guard, for the other call site in this server that bills the same account.
 *
 * `callVision` cannot go through `callJson` — it sends image parts, which `buildRequestBody`
 * has no way to express — but it absolutely must go through the same ledger, or the $0.25 cap
 * would only cover the consultation and an import could spend past it unnoticed.
 */
export const budget = { reserve, settle };

export class AiError extends Error {}

/** Raised when the model answered but the answer was unusable. Retryable; `AiError` is not. */
export class AiShapeError extends AiError {}

const tokens = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0);

type Usage = { inputTokens: number; outputTokens: number; cachedInputTokens: number };

/**
 * Builds the request body for one model.
 *
 * Everything that differs between models is read from the spec rather than branched on an id:
 * which token-limit parameter the model takes, whether `temperature` may be sent at all, whether
 * the response can be schema-enforced, and whether a reasoning effort applies.
 */
export function buildRequestBody(
  job: Job,
  system: string,
  user: string,
  /** A per-request narrowing of the job's schema — see `analystSchemaFor`. */
  schema?: Record<string, unknown>,
  /**
   * Overrides for a turn that is not a single prompt-and-reply.
   *
   * `callAgent` runs a tool loop, so it carries its own growing message list and needs the
   * tool definitions attached. Everything else — the model, the token-limit parameter name,
   * whether temperature may be sent, the enforced schema — stays decided here, which is the
   * whole reason this function exists.
   */
  override?: { messages?: Record<string, unknown>[]; tools?: unknown[]; tool_choice?: unknown },
): { body: string; model: ModelKey } {
  const config = jobConfig(job);
  const spec = specOf(config.model);

  const request: Record<string, unknown> = {
    model: spec.id,
    messages: override?.messages ?? [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    [spec.tokenLimitParam]: config.maxOutputTokens,
  };

  if (override?.tools?.length) {
    request.tools = override.tools;
    request.tool_choice = override.tool_choice ?? 'auto';
  }

  if (spec.supportsTemperature) request.temperature = config.temperature;
  if (spec.supportsReasoningEffort) request.reasoning_effort = config.reasoningEffort;

  request.response_format = spec.supportsStructuredOutputs
    ? {
        type: 'json_schema',
        json_schema: { name: SCHEMAS[job].name, strict: true, schema: schema ?? SCHEMAS[job].schema },
      }
    : { type: 'json_object' };

  return { body: JSON.stringify(request), model: config.model };
}

/** The line appended to a system prompt, which differs when the schema is enforced for real. */
export const schemaInstruction = (job: Job, prose: string) =>
  specOf(jobConfig(job).model).supportsStructuredOutputs ? schemaPromptLine(job) : `JSON 형식으로만 답하세요: ${prose}`;

export async function callJson({
  job,
  system,
  user,
  schema,
}: {
  job: Job;
  system: string;
  user: string;
  /** Narrows this job's schema for this request only — see `analystSchemaFor`. */
  schema?: Record<string, unknown>;
}): Promise<{ data: Record<string, unknown>; meta: AiMeta }> {
  if (!getAiStatus().ready) throw new AiError('AI를 사용할 수 없습니다. 서버 설정과 예산을 확인해 주세요.');

  const config = jobConfig(job);
  const spec = specOf(config.model);
  const { body, model } = buildRequestBody(job, system, user, schema);

  const bytes = Buffer.byteLength(body, 'utf8');
  if (bytes > 120_000) throw new AiError('AI 요청이 너무 큽니다.');

  const reserved = reserve(worstCaseUsd(model, bytes, config.maxOutputTokens));
  let spent = 0;

  try {
    let response: Response;
    try {
      response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
        body,
        signal: AbortSignal.timeout(spec.timeoutMs),
        redirect: 'error',
      });
    } catch {
      // Nothing was billed: no reply means no completion.
      throw new AiError('AI 서버에 연결하지 못했습니다.');
    }

    const raw = await response.text();

    if (!response.ok) {
      /* The status line alone ("HTTP 400") hides the single most useful thing during a model
         migration: which parameter the API refused. The message is server-side only. */
      console.error(`[ai] ${job} ${spec.id} HTTP ${response.status}`, raw.slice(0, 500));
      throw new AiError(`AI 호출이 실패했습니다 (HTTP ${response.status}).`);
    }
    if (Buffer.byteLength(raw) > 400_000) throw new AiError('AI 응답이 너무 깁니다.');

    let payload: {
      choices?: { finish_reason?: string; message?: { content?: string } }[];
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        prompt_tokens_details?: { cached_tokens?: number };
        completion_tokens_details?: { reasoning_tokens?: number };
      };
    };
    try {
      payload = JSON.parse(raw);
    } catch {
      throw new AiError('AI 응답을 해석하지 못했습니다.');
    }

    const usage: Usage = {
      inputTokens: tokens(payload.usage?.prompt_tokens),
      outputTokens: tokens(payload.usage?.completion_tokens),
      cachedInputTokens: tokens(payload.usage?.prompt_tokens_details?.cached_tokens),
    };
    // From here on the model was billed, whatever we make of its answer.
    spent = actualUsd(model, usage);

    if (payload.choices?.[0]?.finish_reason === 'length') {
      /* With a reasoning model this usually means the allowance went on thinking rather than on
         writing, so the number worth naming is the reasoning token count. */
      const reasoning = tokens(payload.usage?.completion_tokens_details?.reasoning_tokens);
      throw new AiShapeError(
        `AI 응답이 중간에 잘렸습니다 (출력 ${usage.outputTokens}${reasoning ? `, 그중 추론 ${reasoning}` : ''} / 상한 ${config.maxOutputTokens}).`,
      );
    }

    let data: unknown;
    try {
      data = JSON.parse(payload.choices?.[0]?.message?.content ?? '');
    } catch {
      throw new AiShapeError('AI가 올바른 JSON을 반환하지 않았습니다.');
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new AiShapeError('AI 응답 형식이 올바르지 않습니다.');
    }

    const requestId = response.headers.get('x-request-id');
    return {
      // Strict schemas have no optional fields, so "nothing to say" arrives as null; the
      // validators downstream were written against absence, and `compact` restores that.
      data: compact(toLegacyShape(job, data as Record<string, unknown>)),
      meta: {
        model: spec.id,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        ...(requestId && /^[\w-]{1,128}$/.test(requestId) ? { requestId } : {}),
      },
    };
  } finally {
    settle(reserved, spent);
  }
}

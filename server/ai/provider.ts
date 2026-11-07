import { closeSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';

export const MODEL = 'gpt-4o-mini';

/** gpt-4o-mini list price, USD per 1M tokens. Revisit if OpenAI changes pricing. */
const PRICE_INPUT_PER_M = 0.15;
const PRICE_OUTPUT_PER_M = 0.6;

/**
 * The ceiling approved for *this* project, in code so an edited .env cannot raise it.
 *
 * $0.25 rather than the original's $1 because the two projects bill the same OpenAI account from
 * two separate ledgers. The original had already reserved $0.67 of its own $1 when this app was
 * built, and a second independent $1 ledger would quietly double the exposure — neither file
 * knows about the other, so the only safe place to be conservative is here.
 */
const HARD_LIMIT_USD = 0.25;

export type { AiMeta } from '../../src/domain/agents/types';
import type { AiMeta } from '../../src/domain/agents/types';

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
  // An env value can only lower the ceiling, never raise it above the approved $1.
  return Math.min(Number(raw ?? HARD_LIMIT_USD), HARD_LIMIT_USD);
}

function readReserved(file: string): number {
  try {
    const value = JSON.parse(readFileSync(file, 'utf8'));
    if (value.version !== 1 || typeof value.reservedUsd !== 'number' || !Number.isFinite(value.reservedUsd) || value.reservedUsd < 0) {
      throw new Error('corrupt');
    }
    return value.reservedUsd;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 0;
    // A damaged ledger must block calls rather than silently bypass the spend cap.
    throw new Error('AI 예산 기록을 확인할 수 없습니다.');
  }
}

export function getAiStatus() {
  const enabled = process.env.AI_ENABLED === 'true';
  const configured = Boolean(process.env.OPENAI_API_KEY?.trim());
  try {
    const spendLimitUsd = spendLimit();
    const reservedUsd = readReserved(budgetFile());
    const ready = enabled && configured && reservedUsd < spendLimitUsd;
    return {
      enabled,
      configured,
      model: MODEL,
      spendLimitUsd,
      reservedUsd,
      ready,
      message: ready
        ? 'AI 코칭을 사용할 수 있습니다. 외부 전송 동의가 필요합니다.'
        : 'AI가 비활성화되었거나 키 또는 예산 한도를 확인해야 합니다.',
    };
  } catch {
    return {
      enabled,
      configured,
      model: MODEL,
      spendLimitUsd: null,
      reservedUsd: null,
      ready: false,
      message: 'AI 예산 설정 또는 기록을 확인해야 합니다.',
    };
  }
}

/**
 * Reserves the worst-case cost of a call before making it. The reservation is written atomically
 * under a lock file and is never refunded, so a failed call still consumes budget — the ledger
 * errs toward stopping early rather than overspending.
 */
function reserve(costUsd: number) {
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
    const reservedUsd = readReserved(file) + costUsd;
    if (reservedUsd > spendLimit()) throw new Error('AI 사용 예산 한도에 도달했습니다.');
    writeFileSync(temporary, JSON.stringify({ version: 1, reservedUsd }), { mode: 0o600, flag: 'wx' });
    renameSync(temporary, file);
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

export class AiError extends Error {}

export async function callJson({
  system,
  user,
  maxOutputTokens = 700,
}: {
  system: string;
  user: string;
  maxOutputTokens?: number;
}): Promise<{ data: Record<string, unknown>; meta: AiMeta }> {
  if (!getAiStatus().ready) throw new AiError('AI를 사용할 수 없습니다. 서버 설정과 예산을 확인해 주세요.');
  if (!Number.isInteger(maxOutputTokens) || maxOutputTokens < 1 || maxOutputTokens > 2000) {
    throw new AiError('AI 요청 형식이 올바르지 않습니다.');
  }

  const body = JSON.stringify({
    model: MODEL,
    temperature: 0.2,
    max_tokens: maxOutputTokens,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
  });

  const bytes = Buffer.byteLength(body, 'utf8');
  if (bytes > 48000) throw new AiError('AI 요청이 너무 큽니다.');

  // UTF-8 byte count is an upper bound on input tokens; add framing headroom.
  reserve(((bytes + 1024) * PRICE_INPUT_PER_M + maxOutputTokens * PRICE_OUTPUT_PER_M) / 1_000_000);

  let response: Response;
  try {
    response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body,
      signal: AbortSignal.timeout(25000),
      redirect: 'error',
    });
  } catch {
    throw new AiError('AI 서버에 연결하지 못했습니다.');
  }

  if (!response.ok) throw new AiError(`AI 호출이 실패했습니다 (HTTP ${response.status}).`);

  const raw = await response.text();
  if (Buffer.byteLength(raw) > 100000) throw new AiError('AI 응답이 너무 깁니다.');

  let payload: {
    choices?: { finish_reason?: string; message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new AiError('AI 응답을 해석하지 못했습니다.');
  }

  if (payload.choices?.[0]?.finish_reason === 'length') {
    throw new AiError('AI 응답이 중간에 잘렸습니다.');
  }

  let data: unknown;
  try {
    data = JSON.parse(payload.choices?.[0]?.message?.content ?? '');
  } catch {
    throw new AiError('AI가 올바른 JSON을 반환하지 않았습니다.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new AiError('AI 응답 형식이 올바르지 않습니다.');
  }

  const tokens = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0);
  const requestId = response.headers.get('x-request-id');

  return {
    data: data as Record<string, unknown>,
    meta: {
      model: MODEL,
      inputTokens: tokens(payload.usage?.prompt_tokens),
      outputTokens: tokens(payload.usage?.completion_tokens),
      ...(requestId && /^[\w-]{1,128}$/.test(requestId) ? { requestId } : {}),
    },
  };
}

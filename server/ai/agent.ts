import { actualUsd, jobConfig, specOf, worstCaseUsd, type Job } from './models';
import { AiError, AiShapeError, budget, buildRequestBody, getAiStatus } from './provider';
import { compact, toLegacyShape } from './schemas';
import { hasTools, runTool, toolsFor, type ToolRecord } from './tools';
import type { AiMeta, Facts } from '../../src/domain/agents/types';

/**
 * One agent's turn: look things up, decide, answer.
 *
 * `callJson` sends a prompt and reads a reply — the right shape for a single-shot transform, and
 * the reason the four roles were fairly described as "four LLM calls in a fixed order". This is
 * the loop that makes them something else: the model is offered the lookups in `tools.ts`, and
 * it chooses which to run, reads the results, and may run more before it commits to an answer.
 * What it chose is returned alongside the answer, so the app can show the user what each coach
 * actually examined.
 *
 * The autonomy is real but bounded, and the bounds are the interesting part:
 *
 *  - **Rounds are capped.** Every round is a billed call, so a model that keeps looking things
 *    up is spending the user's money. At the cap it is told to answer with what it has rather
 *    than cut off, because a truncated turn costs the same and produces nothing.
 *  - **Every round settles against the ledger**, exactly as a single call does. A tool loop
 *    cannot outrun the spend ceiling.
 *  - **Tools are local reads of the facts the phone already sent.** Nothing reaches the network,
 *    the filesystem, or a merchant name. The worst a bad tool call can do is waste one round.
 *  - **Routing is still the router's.** Which role speaks next is decided in code, because the
 *    termination guarantee depends on it — an agent that can summon another agent can also
 *    summon it forever. Choosing evidence is agency; choosing who speaks is control flow.
 */

/**
 * How many times one turn may stop to look something up.
 *
 * Three. Two is enough for the common shape — list the categories, inspect the one that stands
 * out — and the third is the margin for a mistyped category name. A fourth has not, in testing,
 * produced a better answer; it produces a more expensive one.
 */
const MAX_TOOL_ROUNDS = 3;

type Message = Record<string, unknown>;

export type AgentResult = {
  data: Record<string, unknown>;
  meta: AiMeta;
  /** The lookups this turn ran, in order. Shown to the user. */
  lookups: ToolRecord[];
};

const tokens = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0);

/**
 * Posts one round and returns the raw choice.
 *
 * Split out because the loop needs the message object itself — `tool_calls` and all — rather
 * than the parsed JSON that `callJson` hands back.
 */
async function round(
  job: Job,
  body: string,
): Promise<{ message: Record<string, unknown>; finish: string; usage: { inputTokens: number; outputTokens: number; cachedInputTokens: number }; requestId: string | null }> {
  const config = jobConfig(job);
  const spec = specOf(config.model);

  const bytes = Buffer.byteLength(body, 'utf8');
  if (bytes > 120_000) throw new AiError('AI 요청이 너무 큽니다.');

  const reserved = await budget.reserve(worstCaseUsd(config.model, bytes, config.maxOutputTokens));
  let spent = 0;

  try {
    let response: Response;
    try {
      response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
        body,
        signal: AbortSignal.timeout(spec.timeoutMs),
        /* 'manual', not 'error'. The intent is the same — never follow a redirect away from
           the host we meant to call — but Cloudflare Workers does not implement the 'error'
           mode and throws a TypeError while the Request is still being constructed, before
           anything is sent. That is what made every model call on the deployed server fail in
           a tenth of a second and fall back to the rule-based turn, while the same code worked
           locally on Node. With 'manual' a redirect comes back as a 3xx the caller rejects. */
        redirect: 'manual',
      });
    } catch {
      throw new AiError('AI 서버에 연결하지 못했습니다.');
    }

    const raw = await response.text();
    if (!response.ok) {
      console.error(`[agent] ${job} ${spec.id} HTTP ${response.status}`, raw.slice(0, 500));
      throw new AiError(`AI 호출이 실패했습니다 (HTTP ${response.status}).`);
    }
    if (Buffer.byteLength(raw) > 400_000) throw new AiError('AI 응답이 너무 깁니다.');

    let payload: {
      choices?: { finish_reason?: string; message?: Record<string, unknown> }[];
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        prompt_tokens_details?: { cached_tokens?: number };
      };
    };
    try {
      payload = JSON.parse(raw);
    } catch {
      throw new AiError('AI 응답을 해석하지 못했습니다.');
    }

    const usage = {
      inputTokens: tokens(payload.usage?.prompt_tokens),
      outputTokens: tokens(payload.usage?.completion_tokens),
      cachedInputTokens: tokens(payload.usage?.prompt_tokens_details?.cached_tokens),
    };
    spent = actualUsd(config.model, usage);

    const requestId = response.headers.get('x-request-id');
    return {
      message: payload.choices?.[0]?.message ?? {},
      finish: payload.choices?.[0]?.finish_reason ?? '',
      usage,
      requestId: requestId && /^[\w-]{1,128}$/.test(requestId) ? requestId : null,
    };
  } finally {
    await budget.settle(reserved, spent);
  }
}

/**
 * Runs a role's whole turn, tools and all.
 *
 * Falls through to a single plain call for roles with no lookups, so this is the one entry point
 * the orchestrator needs.
 */
export async function callAgent({
  job,
  system,
  user,
  facts,
  schema,
  firstLookup,
}: {
  job: Job;
  system: string;
  user: string;
  /** Read-only, and the only thing the tools can see. */
  facts: Facts;
  schema?: Record<string, unknown>;
  /**
   * A lookup this turn has to open with. Everything after it is the role's own choice.
   *
   * Asking in the prompt was not enough: told to check the official statistics, the analyst on the
   * small model went straight to the category instead, on every live run.
   */
  firstLookup?: string;
}): Promise<AgentResult> {
  if (!(await getAiStatus()).ready) throw new AiError('AI를 사용할 수 없습니다. 서버 설정과 예산을 확인해 주세요.');

  const config = jobConfig(job);
  const spec = specOf(config.model);
  const tools = toolsFor(job);

  const messages: Message[] = [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];

  const lookups: ToolRecord[] = [];
  let inputTokens = 0;
  let outputTokens = 0;
  let requestId: string | null = null;

  for (let attempt = 0; attempt <= MAX_TOOL_ROUNDS; attempt += 1) {
    /* On the last allowed round the lookups are withdrawn rather than left on the table. A model
       that calls a tool it cannot be answered from produces nothing usable, and the turn has
       already been paid for. */
    const offerTools = hasTools(job) && attempt < MAX_TOOL_ROUNDS;

    const body = buildRequestBody(job, '', '', schema, {
      messages,
      ...(offerTools
        ? {
            tools,
            tool_choice: attempt === 0 && firstLookup ? { type: 'function', function: { name: firstLookup } } : 'auto',
          }
        : {}),
    });

    const result = await round(job, body.body);
    inputTokens += result.usage.inputTokens;
    outputTokens += result.usage.outputTokens;
    requestId = result.requestId ?? requestId;

    const calls = Array.isArray(result.message.tool_calls) ? result.message.tool_calls : [];

    if (calls.length && offerTools) {
      messages.push(result.message);

      for (const call of calls) {
        const entry = call as { id?: string; function?: { name?: string; arguments?: string } };
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(entry.function?.arguments ?? '{}');
        } catch {
          /* A model that emits malformed arguments is told so by the tool's own error reply. */
        }

        const { result: value, record } = runTool(facts, { name: entry.function?.name ?? '', args });
        lookups.push(record);
        messages.push({
          role: 'tool',
          tool_call_id: entry.id ?? '',
          content: JSON.stringify(value),
        });
      }
      continue;
    }

    if (result.finish === 'length') {
      throw new AiShapeError(`AI 응답이 중간에 잘렸습니다 (출력 ${outputTokens} / 상한 ${config.maxOutputTokens}).`);
    }

    let data: unknown;
    try {
      data = JSON.parse(typeof result.message.content === 'string' ? result.message.content : '');
    } catch {
      throw new AiShapeError('AI가 올바른 JSON을 반환하지 않았습니다.');
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new AiShapeError('AI 응답 형식이 올바르지 않습니다.');
    }

    return {
      data: compact(toLegacyShape(job, data as Record<string, unknown>)),
      meta: {
        model: spec.id,
        inputTokens,
        outputTokens,
        ...(requestId ? { requestId } : {}),
      },
      lookups,
    };
  }

  throw new AiShapeError('조회만 반복하고 답을 내지 못했습니다.');
}

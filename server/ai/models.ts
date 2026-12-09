import type { Role } from '../../src/domain/agents/types';

/**
 * Which model each role uses, and everything the HTTP layer has to know to call it correctly.
 *
 * One model for every role was fine while there was one model. Per-role assignment makes the
 * differences between them load-bearing, and those differences are not only quality: gpt-5.x
 * takes a different token-limit parameter, counts reasoning tokens against that limit, and does
 * not document `temperature` at all. Encoding that per model — rather than branching on a string
 * at each call site — is what keeps `callJson` from growing a thicket of `if (model.startsWith(…))`.
 *
 * Every figure below was read from the official documentation on 2026-11-07 and the ids were
 * confirmed against this account's own /v1/models listing on the same day:
 *
 *   https://developers.openai.com/api/docs/pricing
 *   https://developers.openai.com/api/docs/models/gpt-5.4
 *   https://developers.openai.com/api/docs/models/gpt-5.4-mini
 *
 * If a price here is wrong the budget guard is wrong, and it fails *open* — it would under-reserve
 * and overspend. Re-check both numbers whenever a model is added.
 */

export type ReasoningEffort = 'none' | 'low' | 'medium' | 'high' | 'xhigh';

export type ModelSpec = {
  /** The id sent to the API. */
  id: string;
  /** USD per 1M tokens. */
  inputPerM: number;
  outputPerM: number;
  /**
   * USD per 1M cached input tokens.
   *
   * Prompt caching is why this matters here: the consultation re-sends the whole blackboard every
   * turn, so from the second turn on a large part of the prompt is a cache hit. Billing it at the
   * full input rate would make the ledger overstate spend by a factor of several.
   */
  cachedInputPerM: number;
  /** `max_tokens` is deprecated and rejected by reasoning models; gpt-5.x takes the new name. */
  tokenLimitParam: 'max_tokens' | 'max_completion_tokens';
  /**
   * Whether to send `temperature` at all.
   *
   * The gpt-5.x model pages list their supported features and `temperature` is not among them.
   * Omitting a parameter is always safe; sending an unsupported one is a 400 that would turn
   * every single turn into a rule-based fallback. So it is omitted unless documented.
   */
  supportsTemperature: boolean;
  /** `response_format: {type:'json_schema', json_schema:{strict:true,…}}`. */
  supportsStructuredOutputs: boolean;
  /**
   * Whether the model accepts image content parts.
   *
   * Reading a statement screenshot is the one job here that needs it, and a model without it
   * fails the call outright rather than degrading — so the vision path checks this flag before
   * it reserves anything against the budget.
   */
  supportsImageInput: boolean;
  supportsReasoningEffort: boolean;
  /** Hard ceiling the API itself enforces, for validating our own caps. */
  maxOutputTokens: number;
  contextWindow: number;
  /**
   * How long to wait. A reasoning model with effort above `none` thinks before it writes, so the
   * 25s that was generous for gpt-4o-mini is not generous for gpt-5.4.
   */
  timeoutMs: number;
};

export const MODELS = {
  'gpt-5.4': {
    id: 'gpt-5.4',
    inputPerM: 2.5,
    outputPerM: 15.0,
    cachedInputPerM: 0.25,
    tokenLimitParam: 'max_completion_tokens',
    supportsTemperature: false,
    supportsStructuredOutputs: true,
    supportsImageInput: true,
    supportsReasoningEffort: true,
    maxOutputTokens: 128_000,
    contextWindow: 1_050_000,
    timeoutMs: 60_000,
  },
  'gpt-5.4-mini': {
    id: 'gpt-5.4-mini',
    inputPerM: 0.75,
    outputPerM: 4.5,
    cachedInputPerM: 0.075,
    tokenLimitParam: 'max_completion_tokens',
    supportsTemperature: false,
    supportsStructuredOutputs: true,
    supportsImageInput: true,
    supportsReasoningEffort: true,
    maxOutputTokens: 128_000,
    contextWindow: 400_000,
    timeoutMs: 45_000,
  },
  /** Kept so the before/after comparison can run the old configuration unchanged. */
  'gpt-4o-mini': {
    id: 'gpt-4o-mini',
    inputPerM: 0.15,
    outputPerM: 0.6,
    cachedInputPerM: 0.075,
    tokenLimitParam: 'max_tokens',
    supportsTemperature: true,
    supportsStructuredOutputs: true,
    supportsImageInput: true,
    supportsReasoningEffort: false,
    maxOutputTokens: 16_384,
    contextWindow: 128_000,
    timeoutMs: 25_000,
  },
} as const satisfies Record<string, ModelSpec>;

export type ModelKey = keyof typeof MODELS;

/** Anything the server can call a model for. */
export type Job = Role | 'assist' | 'vision' | 'receipt' | 'weekplan';

export type JobConfig = {
  model: ModelKey;
  /**
   * Output budget, in tokens.
   *
   * For gpt-5.x this bound covers **reasoning tokens as well as visible ones**, so it cannot be
   * the 600 that sufficed for a non-reasoning model: the model would spend the whole allowance
   * thinking, return `finish_reason: 'length'`, and every turn would degrade to the rule-based
   * path. These are sized for the visible JSON plus headroom at the configured effort.
   */
  maxOutputTokens: number;
  /**
   * Deliberately `none` everywhere by default — the documented default for both gpt-5.4 models.
   *
   * At `none` these behave as strong non-reasoning models, which is already a large step up from
   * gpt-4o-mini, and the output token count stays close to the visible answer. Raising it is a
   * cost decision, not a code change: at $15/1M output, `medium` on five turns can multiply the
   * cost of a consultation several times over. See `REASONING_EFFORT_NOTE` below.
   */
  reasoningEffort: ReasoningEffort;
  /** Only sent to models that document it. */
  temperature: number;
};

export const REASONING_EFFORT_NOTE =
  '추론 강도는 전 역할 none(문서상 기본값)입니다. 올리면 출력 토큰이 늘어 비용이 배수로 증가합니다.';

/**
 * The per-role assignment.
 *
 * The analyst reads rollups and writes one observation plus a question — a job the mini model
 * does well and the one turn that happens twice. The other three decide things: a plan's numbers,
 * a verdict on them, and the text the user walks away with. Those get the full model.
 */
export const JOBS: Record<Job, JobConfig> = {
  분석가: { model: 'gpt-5.4-mini', maxOutputTokens: 1200, reasoningEffort: 'none', temperature: 0.5 },
  전략가: { model: 'gpt-5.4', maxOutputTokens: 1400, reasoningEffort: 'none', temperature: 0.1 },
  검토관: { model: 'gpt-5.4', maxOutputTokens: 1400, reasoningEffort: 'none', temperature: 0 },
  코치: { model: 'gpt-5.4', maxOutputTokens: 1800, reasoningEffort: 'none', temperature: 0.3 },
  assist: { model: 'gpt-5.4-mini', maxOutputTokens: 1600, reasoningEffort: 'none', temperature: 0.1 },
  /* Reading a slice of a statement is transcription, not judgement: the mini model does it well,
     and this is the job that runs many times for a single import, so its price per call is what
     decides whether a long screenshot is affordable at all. Temperature 0 — there is exactly one
     correct answer to "what does this row say". */
  vision: { model: 'gpt-5.4-mini', maxOutputTokens: 1800, reasoningEffort: 'none', temperature: 0 },
  /* A grocery receipt is transcription plus a shelf-life guess per line; the mini model is
     enough, and temperature 0 because there is one right reading of "서울우유 1L". */
  receipt: { model: 'gpt-5.4-mini', maxOutputTokens: 1800, reasoningEffort: 'none', temperature: 0 },
  /* The weekly plan is a short, creative-but-bounded list. A little temperature keeps the
     suggestions from being the same every week; `sanitizePlan` bounds what it can say. */
  weekplan: { model: 'gpt-5.4-mini', maxOutputTokens: 1400, reasoningEffort: 'none', temperature: 0.4 },
};

/** The configuration this project shipped with, for the comparison harness. */
export const LEGACY_JOBS: Record<Job, JobConfig> = {
  분석가: { model: 'gpt-4o-mini', maxOutputTokens: 600, reasoningEffort: 'none', temperature: 0.2 },
  전략가: { model: 'gpt-4o-mini', maxOutputTokens: 600, reasoningEffort: 'none', temperature: 0.2 },
  검토관: { model: 'gpt-4o-mini', maxOutputTokens: 600, reasoningEffort: 'none', temperature: 0.2 },
  코치: { model: 'gpt-4o-mini', maxOutputTokens: 800, reasoningEffort: 'none', temperature: 0.2 },
  assist: { model: 'gpt-4o-mini', maxOutputTokens: 900, reasoningEffort: 'none', temperature: 0.2 },
  vision: { model: 'gpt-4o-mini', maxOutputTokens: 1600, reasoningEffort: 'none', temperature: 0 },
  receipt: { model: 'gpt-4o-mini', maxOutputTokens: 1600, reasoningEffort: 'none', temperature: 0 },
  weekplan: { model: 'gpt-4o-mini', maxOutputTokens: 1000, reasoningEffort: 'none', temperature: 0.4 },
};

/**
 * Resolves the configuration for one job, honouring an environment override.
 *
 * `WALLET_COACH_MODELS=legacy` runs the whole server on the old single-model setup. That exists
 * for the A/B harness and for a fast way to answer "is this the model or is this us?" — not as a
 * supported production mode.
 */
export function jobConfig(job: Job): JobConfig {
  const table = process.env.WALLET_COACH_MODELS === 'legacy' ? LEGACY_JOBS : JOBS;
  const config = table[job];

  const spec = MODELS[config.model];
  if (config.maxOutputTokens > spec.maxOutputTokens) {
    throw new Error(`${job}: ${config.model}의 최대 출력 토큰(${spec.maxOutputTokens})을 넘습니다.`);
  }
  return config;
}

export const specOf = (model: ModelKey): ModelSpec => MODELS[model];

/**
 * Worst-case USD for one call, used to reserve before the request goes out.
 *
 * Input is bounded by the request's own byte count (UTF-8 bytes are an upper bound on tokens),
 * output by the cap we are about to send. No cache discount is assumed here: a reservation must
 * never be smaller than what the call can actually cost.
 */
export function worstCaseUsd(model: ModelKey, requestBytes: number, maxOutputTokens: number): number {
  const spec = MODELS[model];
  return ((requestBytes + 1024) * spec.inputPerM + maxOutputTokens * spec.outputPerM) / 1_000_000;
}

/** Actual USD for a completed call, from the usage the API reported. */
export function actualUsd(
  model: ModelKey,
  usage: { inputTokens: number; outputTokens: number; cachedInputTokens: number },
): number {
  const spec = MODELS[model];
  const fresh = Math.max(0, usage.inputTokens - usage.cachedInputTokens);
  return (
    (fresh * spec.inputPerM + usage.cachedInputTokens * spec.cachedInputPerM + usage.outputTokens * spec.outputPerM) /
    1_000_000
  );
}

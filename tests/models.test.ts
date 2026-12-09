import { beforeEach, describe, expect, it } from 'vitest';
import {
  actualUsd,
  JOBS,
  jobConfig,
  LEGACY_JOBS,
  MODELS,
  specOf,
  worstCaseUsd,
  type Job,
} from '../server/ai/models';
import { buildRequestBody, schemaInstruction } from '../server/ai/provider';
import { analystSchemaFor, compact, SCHEMAS, toLegacyShape } from '../server/ai/schemas';
import { SCHEMA_BY_ROLE } from '../src/domain/agents/roles';

/**
 * The model registry is the one place where getting a number wrong is silent and expensive: an
 * input price that is too low makes the budget guard under-reserve, and the $0.25 ceiling then
 * stops meaning anything. These tests pin the published figures and the per-model API quirks.
 */

const ALL_JOBS = Object.keys(JOBS) as Job[];

beforeEach(() => {
  delete process.env.WALLET_COACH_MODELS;
});

describe('published prices', () => {
  // Read from https://developers.openai.com/api/docs/pricing on 2026-11-07.
  it('matches the documented rates', () => {
    expect(MODELS['gpt-5.4'].inputPerM).toBe(2.5);
    expect(MODELS['gpt-5.4'].outputPerM).toBe(15.0);
    expect(MODELS['gpt-5.4'].cachedInputPerM).toBe(0.25);

    expect(MODELS['gpt-5.4-mini'].inputPerM).toBe(0.75);
    expect(MODELS['gpt-5.4-mini'].outputPerM).toBe(4.5);
    expect(MODELS['gpt-5.4-mini'].cachedInputPerM).toBe(0.075);

    expect(MODELS['gpt-4o-mini'].inputPerM).toBe(0.15);
    expect(MODELS['gpt-4o-mini'].outputPerM).toBe(0.6);
  });

  it('never prices a cached input token above a fresh one', () => {
    for (const spec of Object.values(MODELS)) {
      expect(spec.cachedInputPerM).toBeLessThanOrEqual(spec.inputPerM);
    }
  });
});

describe('per-role assignment', () => {
  it('puts the deciding roles on the full model and the analyst on the mini one', () => {
    expect(jobConfig('분석가').model).toBe('gpt-5.4-mini');
    expect(jobConfig('전략가').model).toBe('gpt-5.4');
    expect(jobConfig('검토관').model).toBe('gpt-5.4');
    expect(jobConfig('코치').model).toBe('gpt-5.4');
    expect(jobConfig('assist').model).toBe('gpt-5.4-mini');
  });

  it('runs the old single-model setup when asked, for the comparison harness', () => {
    process.env.WALLET_COACH_MODELS = 'legacy';
    for (const job of ALL_JOBS) expect(jobConfig(job).model).toBe('gpt-4o-mini');
  });

  it('keeps every output cap inside what the model itself allows', () => {
    for (const table of [JOBS, LEGACY_JOBS]) {
      for (const [job, config] of Object.entries(table)) {
        expect(config.maxOutputTokens, job).toBeLessThanOrEqual(MODELS[config.model].maxOutputTokens);
      }
    }
  });

  it('gives reasoning models room for more than the visible answer', () => {
    /* `max_completion_tokens` covers reasoning tokens too. The 600 that sufficed for a
       non-reasoning model would be spent thinking, and every turn would hit finish_reason:length. */
    for (const job of ALL_JOBS) {
      const config = jobConfig(job);
      if (specOf(config.model).supportsReasoningEffort) expect(config.maxOutputTokens).toBeGreaterThanOrEqual(1200);
    }
  });

  it('defaults every role to the documented "none" effort, which is the cheap setting', () => {
    for (const job of ALL_JOBS) expect(jobConfig(job).reasoningEffort).toBe('none');
  });
});

describe('request body', () => {
  it('sends max_completion_tokens to gpt-5.x and never the deprecated max_tokens', () => {
    const { body } = buildRequestBody('전략가', 'sys', 'user');
    const request = JSON.parse(body);
    expect(request.model).toBe('gpt-5.4');
    expect(request.max_completion_tokens).toBe(JOBS['전략가'].maxOutputTokens);
    expect(request.max_tokens).toBeUndefined();
  });

  it('omits temperature for models that do not document it', () => {
    // Sending an unsupported parameter is a 400, and a 400 sends the turn to the rule-based path.
    const request = JSON.parse(buildRequestBody('코치', 'sys', 'user').body);
    expect('temperature' in request).toBe(false);
    expect(request.reasoning_effort).toBe('none');
  });

  it('sends temperature and max_tokens on the legacy model', () => {
    process.env.WALLET_COACH_MODELS = 'legacy';
    const request = JSON.parse(buildRequestBody('코치', 'sys', 'user').body);
    expect(request.model).toBe('gpt-4o-mini');
    expect(request.temperature).toBe(0.2);
    expect(request.max_tokens).toBe(800);
    expect(request.max_completion_tokens).toBeUndefined();
    expect('reasoning_effort' in request).toBe(false);
  });

  it('enforces a strict schema where the model supports one', () => {
    for (const job of ALL_JOBS) {
      const request = JSON.parse(buildRequestBody(job, 'sys', 'user').body);
      expect(request.response_format.type, job).toBe('json_schema');
      expect(request.response_format.json_schema.strict, job).toBe(true);
      expect(request.response_format.json_schema.name, job).toBe(SCHEMAS[job].name);
    }
  });

  it('never repeats a hand-written schema next to an enforced one', () => {
    /* Every model in the registry supports Structured Outputs, legacy included, so the prose
       schema is not sent to any of them — two descriptions of one contract is how they drift.
       The prose branch stays in `schemaInstruction` for a model that might not support it. */
    for (const mode of [undefined, 'legacy']) {
      if (mode) process.env.WALLET_COACH_MODELS = mode;
      else delete process.env.WALLET_COACH_MODELS;
      for (const job of ALL_JOBS) {
        /* `assist` and `vision` have no hand-written prose schema to drift from — they were
           born enforced — so the placeholder stands in for the prose branch's argument. */
        const born = ['assist', 'vision', 'receipt', 'weekplan'];
        const prose = born.includes(job) ? '{}' : SCHEMA_BY_ROLE[job as keyof typeof SCHEMA_BY_ROLE];
        const line = schemaInstruction(job, prose);
        expect(line, `${job}/${mode ?? 'current'}`).not.toContain('JSON 형식으로만');
        expect(line).toContain(SCHEMAS[job].name);
      }
    }
  });
});

describe('schemas obey strict mode', () => {
  const walk = (node: unknown, path: string, seen: string[]) => {
    if (!node || typeof node !== 'object') return;
    const schema = node as Record<string, unknown>;
    if (schema.type === 'object') {
      const properties = (schema.properties ?? {}) as Record<string, unknown>;
      const required = (schema.required ?? []) as string[];
      // Strict mode: no optionality, and nothing beyond what is declared.
      expect(schema.additionalProperties, path).toBe(false);
      expect([...required].sort(), path).toEqual(Object.keys(properties).sort());
      seen.push(...Object.keys(properties));
      for (const [key, child] of Object.entries(properties)) walk(child, `${path}.${key}`, seen);
    }
    if (schema.items) walk(schema.items, `${path}[]`, seen);
  };

  it.each(ALL_JOBS)('%s', (job) => {
    const names: string[] = [];
    walk(SCHEMAS[job].schema, job, names);
    expect(names.length).toBeGreaterThan(0);
    // ASCII property names: a non-ASCII identifier is an unnecessary bet on the validator.
    for (const name of names) expect(name, `${job}.${name}`).toMatch(/^[A-Za-z0-9_]+$/);
  });

  it('pins the analyst finding to this user’s own categories', () => {
    const narrowed = analystSchemaFor(['카페', '배달']) as any;
    expect(narrowed.properties.finding.properties.category.enum).toEqual(['카페', '배달']);
    // Narrowing must not disturb the rest of the contract.
    expect(narrowed.additionalProperties).toBe(false);
    expect([...narrowed.required].sort()).toEqual(['finding', 'message', 'options', 'question']);
    expect(narrowed.properties.finding.required).toContain('observation');
    // And must not mutate the shared base schema.
    expect((SCHEMAS['분석가'].schema as any).properties.finding.properties.category.enum).toBeUndefined();
  });

  it('declines to narrow when there are no categories to narrow to', () => {
    expect(analystSchemaFor([])).toBeNull();
  });

  it('sends the narrowed schema for the analyst only', () => {
    const narrowed = analystSchemaFor(['카페']) ?? undefined;
    const request = JSON.parse(buildRequestBody('분석가', 's', 'u', narrowed).body);
    expect(request.response_format.json_schema.schema.properties.finding.properties.category.enum).toEqual(['카페']);

    const untouched = JSON.parse(buildRequestBody('전략가', 's', 'u').body);
    expect(untouched.response_format.json_schema.schema).toEqual(SCHEMAS['전략가'].schema);
  });

  it('requires the assist rule to carry a condition', () => {
    const rules = (SCHEMAS.assist.schema as any).properties.rules.items;
    expect(rules.required).toContain('when');
    expect(rules.properties.when.type).toBe('object');
  });
});

describe('adapters', () => {
  it('renames the reviewer fields back to what verdict.ts reads', () => {
    const renamed = toLegacyShape('검토관', {
      conflictsWithUser: true,
      quote: '카페는 못 끊어요',
      missingReplacementCost: false,
      exceedsRollup: false,
      sustainabilityConcern: true,
      concernGround: '주 3회는 어렵습니다',
      message: '확인했습니다',
    });
    expect(renamed).toMatchObject({
      사용자발언과충돌: true,
      인용: '카페는 못 끊어요',
      대체비용누락: false,
      집계초과: false,
      지속가능성우려: true,
      우려근거: '주 3회는 어렵습니다',
      message: '확인했습니다',
    });
    expect('conflictsWithUser' in renamed).toBe(false);
  });

  it('leaves every other job alone', () => {
    const data = { message: 'x', needsUser: false };
    expect(toLegacyShape('전략가', data)).toEqual(data);
  });

  it('turns the nulls a strict schema produces back into absence', () => {
    // Downstream validators were written against absence and reject null as malformed.
    expect(compact({ question: null, options: null, message: 'x' })).toEqual({ message: 'x' });
    expect(compact({ rules: [{ when: { dayType: null, minAmount: 20000 } }] })).toEqual({
      rules: [{ when: { minAmount: 20000 } }],
    });
  });

  it('keeps falsy values that are not null', () => {
    expect(compact({ needsUser: false, frequency: 0, text: '' })).toEqual({
      needsUser: false,
      frequency: 0,
      text: '',
    });
  });
});

describe('cost arithmetic', () => {
  it('reserves more than any real call can cost', () => {
    const bytes = 8_000;
    const cap = 1_400;
    const worst = worstCaseUsd('gpt-5.4', bytes, cap);
    // The real call cannot use more input than the bytes sent, nor more output than the cap.
    const real = actualUsd('gpt-5.4', { inputTokens: bytes, outputTokens: cap, cachedInputTokens: 0 });
    expect(worst).toBeGreaterThanOrEqual(real);
  });

  it('bills cached input at the cached rate', () => {
    const fresh = actualUsd('gpt-5.4', { inputTokens: 10_000, outputTokens: 0, cachedInputTokens: 0 });
    const cached = actualUsd('gpt-5.4', { inputTokens: 10_000, outputTokens: 0, cachedInputTokens: 9_000 });
    expect(cached).toBeLessThan(fresh);
    // 1,000 fresh at $2.50/M + 9,000 cached at $0.25/M.
    expect(cached).toBeCloseTo((1_000 * 2.5 + 9_000 * 0.25) / 1_000_000, 10);
  });

  it('never bills a negative amount when the API reports more cached than prompt tokens', () => {
    expect(actualUsd('gpt-5.4', { inputTokens: 100, outputTokens: 0, cachedInputTokens: 500 })).toBeGreaterThanOrEqual(0);
  });

  it('prices the upgrade honestly against the old configuration', () => {
    /* Token counts measured from a real seven-turn consultation on gpt-4o-mini
       (tests/live.consult.mjs keep, 2026-11-07): 11,173 in / 853 out. */
    const legacy = actualUsd('gpt-4o-mini', { inputTokens: 11_173, outputTokens: 853, cachedInputTokens: 0 });
    const analyst = actualUsd('gpt-5.4-mini', { inputTokens: 2_182, outputTokens: 226, cachedInputTokens: 0 });
    const rest = actualUsd('gpt-5.4', { inputTokens: 8_991, outputTokens: 627, cachedInputTokens: 0 });

    // The same consultation costs roughly 16× more. That is the trade, stated in a test so it
    // cannot be discovered by watching the budget drain.
    expect(legacy).toBeCloseTo(0.0022, 4);
    expect(analyst + rest).toBeGreaterThan(0.03);
    expect(analyst + rest).toBeLessThan(0.04);
    expect((analyst + rest) / legacy).toBeGreaterThan(10);
  });
});

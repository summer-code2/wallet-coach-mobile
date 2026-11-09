import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { JOBS, MODELS, REASONING_EFFORT_NOTE, specOf, type Job } from './ai/models';
import { HARD_LIMIT_USD, getAiStatus } from './ai/provider';
import { LIMITS } from '../src/domain/agents/limits';
import type { Role } from '../src/domain/agents/types';

/**
 * What the operator can see.
 *
 * The admin console is about the *server*, not about anybody's money. That is not a limitation
 * worked around — it is the product's design showing through: this process never receives a
 * merchant name or a transaction row, so there is no user data here to administer even if
 * someone wanted to. What it does hold is the part that costs money and can go wrong — a spend
 * ledger, a model configuration, and an append-only record of every agent run — and that is
 * exactly what an operator needs to answer "is it working, and what is it costing me".
 *
 * Everything below is read-only. The one write the console offers (lowering the spend ceiling)
 * goes through the same env path a developer would use, and can only ever lower it; see
 * `spendLimit` in ai/provider.ts.
 */

type TraceRow = {
  loggedAt: string;
  runId?: string;
  step?: number;
  role?: Role;
  event?: string;
  reason?: string;
  message?: string;
  plan?: string;
  approved?: boolean;
  asksUser?: boolean;
  nextRole?: Role | null;
  note?: string;
  repaired?: boolean;
  meta?: { model?: string; inputTokens?: number; outputTokens?: number };
};

const traceFile = () => resolve(process.env.AI_TRACE_FILE || '.data/agent-trace.log');

/**
 * The last N lines of the trace, parsed.
 *
 * Read from the end rather than parsed whole: this file only grows, and an operator looking at
 * a dashboard wants today, not everything since the project started. A malformed line is
 * skipped rather than failing the request — a log is evidence, and partially readable evidence
 * is still worth showing.
 */
function readTrace(maxRows = 4_000): TraceRow[] {
  let text: string;
  try {
    text = readFileSync(traceFile(), 'utf8');
  } catch {
    return [];
  }

  const lines = text.split('\n').filter(Boolean);
  const rows: TraceRow[] = [];
  for (const line of lines.slice(-maxRows)) {
    try {
      const row = JSON.parse(line) as TraceRow;
      if (row && typeof row === 'object' && typeof row.loggedAt === 'string') rows.push(row);
    } catch {
      /* one unreadable line must not hide the rest */
    }
  }
  return rows;
}

export type RunSummary = {
  runId: string;
  startedAt: string;
  endedAt: string;
  /** Milliseconds from the first trace row to the last. */
  durationMs: number;
  /** Roles in the order they actually spoke. */
  roles: Role[];
  turns: number;
  rejections: number;
  /** Turns the model answered badly enough to be asked again. */
  repairs: number;
  /** Turns that gave up on the model and used the rule-based path. */
  fallbacks: number;
  errors: number;
  /** The plan the run finished on, as one line, when it reached one. */
  plan: string | null;
  models: string[];
  inputTokens: number;
  outputTokens: number;
};

function summariseRuns(rows: TraceRow[]): RunSummary[] {
  const byRun = new Map<string, TraceRow[]>();
  for (const row of rows) {
    if (!row.runId) continue;
    const list = byRun.get(row.runId) ?? [];
    list.push(row);
    byRun.set(row.runId, list);
  }

  const runs: RunSummary[] = [];
  for (const [runId, list] of byRun) {
    const sorted = [...list].sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
    const startedAt = sorted[0].loggedAt;
    const endedAt = sorted[sorted.length - 1].loggedAt;

    const completed = sorted.filter((row) => row.event === 'completed');
    const models = [...new Set(sorted.map((row) => row.meta?.model).filter((value): value is string => Boolean(value)))];

    runs.push({
      runId,
      startedAt,
      endedAt,
      durationMs: Math.max(0, Date.parse(endedAt) - Date.parse(startedAt)),
      roles: completed.map((row) => row.role).filter((role): role is Role => Boolean(role)),
      turns: completed.length,
      rejections: completed.filter((row) => row.approved === false).length,
      repairs: sorted.filter((row) => row.event === 'repair').length,
      fallbacks: sorted.filter((row) => row.event === 'fallback').length,
      errors: sorted.filter((row) => row.event === 'error').length,
      plan: [...completed].reverse().find((row) => row.plan)?.plan ?? null,
      models,
      inputTokens: sorted.reduce((sum, row) => sum + (row.meta?.inputTokens ?? 0), 0),
      outputTokens: sorted.reduce((sum, row) => sum + (row.meta?.outputTokens ?? 0), 0),
    });
  }

  return runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/** The dashboard's figures. Every one is counted from the trace or read from the ledger. */
export async function adminOverview() {
  const rows = readTrace();
  const runs = summariseRuns(rows);
  const status = await getAiStatus();

  const since = Date.now() - 24 * 60 * 60 * 1000;
  const recent = runs.filter((run) => Date.parse(run.startedAt) >= since);

  const finished = runs.filter((run) => run.turns > 0);
  const medianDuration = median(finished.map((run) => run.durationMs));

  let logBytes = 0;
  try {
    logBytes = statSync(traceFile()).size;
  } catch {
    /* no log yet */
  }

  return {
    budget: {
      limitUsd: status.spendLimitUsd,
      approvedCeilingUsd: HARD_LIMIT_USD,
      spentUsd: status.spentUsd,
      committedUsd: status.reservedUsd,
      calls: status.calls,
      ready: status.ready,
    },
    server: {
      enabled: status.enabled,
      keyConfigured: status.configured,
      message: status.message,
      headlineModel: status.model,
      logBytes,
    },
    activity: {
      runsTotal: runs.length,
      runsLast24h: recent.length,
      turnsTotal: runs.reduce((sum, run) => sum + run.turns, 0),
      rejections: runs.reduce((sum, run) => sum + run.rejections, 0),
      repairs: runs.reduce((sum, run) => sum + run.repairs, 0),
      fallbacks: runs.reduce((sum, run) => sum + run.fallbacks, 0),
      errors: runs.reduce((sum, run) => sum + run.errors, 0),
      medianDurationMs: medianDuration,
      inputTokens: runs.reduce((sum, run) => sum + run.inputTokens, 0),
      outputTokens: runs.reduce((sum, run) => sum + run.outputTokens, 0),
    },
    /** Spend per day, oldest first, for the chart. Derived from token counts, not re-billed. */
    daily: dailySpend(runs),
    recentRuns: runs.slice(0, 20),
  };
}

/**
 * Tokens per day, priced with the same table the ledger uses.
 *
 * Deliberately labelled as derived: the ledger is the authority on money, and this is an
 * attribution of it across days. They can differ slightly — a call billed at a cache rate, a
 * reservation released — and the dashboard says so rather than presenting two totals as one.
 */
function dailySpend(runs: RunSummary[]) {
  const byDay = new Map<string, { usd: number; runs: number; turns: number }>();

  for (const run of runs) {
    const day = run.startedAt.slice(0, 10);
    const model = run.models[0];
    const spec = model ? Object.values(MODELS).find((item) => item.id === model) : undefined;
    const usd = spec
      ? (run.inputTokens * spec.inputPerM + run.outputTokens * spec.outputPerM) / 1_000_000
      : 0;

    const row = byDay.get(day) ?? { usd: 0, runs: 0, turns: 0 };
    row.usd += usd;
    row.runs += 1;
    row.turns += run.turns;
    byDay.set(day, row);
  }

  return [...byDay.entries()]
    .map(([day, row]) => ({ day, ...row }))
    .sort((a, b) => a.day.localeCompare(b.day))
    .slice(-14);
}

const median = (values: number[]): number => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
};

/** Every run, newest first, for the runs table. */
export function adminRuns(limit = 100) {
  return { runs: summariseRuns(readTrace()).slice(0, limit) };
}

/** One run, step by step. The `input`/`output` payloads are omitted — they are large and noisy. */
export function adminRun(runId: string) {
  const rows = readTrace().filter((row) => row.runId === runId);
  if (!rows.length) return null;

  return {
    runId,
    steps: rows
      .sort((a, b) => a.loggedAt.localeCompare(b.loggedAt))
      .map((row) => ({
        at: row.loggedAt,
        step: row.step ?? null,
        role: row.role ?? null,
        event: row.event ?? null,
        approved: row.approved ?? null,
        nextRole: row.nextRole ?? null,
        plan: row.plan ?? null,
        note: row.note ?? null,
        reason: row.reason ?? row.message ?? null,
        repaired: row.repaired ?? null,
        model: row.meta?.model ?? null,
        inputTokens: row.meta?.inputTokens ?? null,
        outputTokens: row.meta?.outputTokens ?? null,
      })),
  };
}

/**
 * The configuration the agents actually run on.
 *
 * Read straight out of the same modules the server uses, so this page cannot drift from
 * behaviour the way a hand-maintained settings screen does.
 */
export function adminConfig() {
  const jobs = (Object.keys(JOBS) as Job[]).map((job) => {
    const config = JOBS[job];
    const spec = specOf(config.model);
    return {
      job,
      model: spec.id,
      maxOutputTokens: config.maxOutputTokens,
      reasoningEffort: config.reasoningEffort,
      temperature: spec.supportsTemperature ? config.temperature : null,
      inputPerM: spec.inputPerM,
      outputPerM: spec.outputPerM,
      cachedInputPerM: spec.cachedInputPerM,
      supportsImageInput: spec.supportsImageInput,
      timeoutMs: spec.timeoutMs,
    };
  });

  return {
    jobs,
    limits: LIMITS,
    reasoningNote: REASONING_EFFORT_NOTE,
    models: Object.values(MODELS).map((spec) => ({
      id: spec.id,
      inputPerM: spec.inputPerM,
      outputPerM: spec.outputPerM,
      cachedInputPerM: spec.cachedInputPerM,
      contextWindow: spec.contextWindow,
      maxOutputTokens: spec.maxOutputTokens,
      supportsImageInput: spec.supportsImageInput,
    })),
  };
}

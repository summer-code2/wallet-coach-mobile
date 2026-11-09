import { API_BASE_LABEL, API_BASE_URL, ApiError } from '@/api/client';
import type { Role } from '@/domain/agents/types';

/**
 * The admin console's half of the API.
 *
 * Separate from `client.ts` because it answers a different question. That file is the consumer
 * app talking about one person's month; this one is the operator asking about the server — what
 * it has spent, what it is configured to do, and what the agents actually did. Nothing here
 * carries user data, because the server has none to carry.
 */

const TIMEOUT_MS = 10_000;

async function get<T>(path: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(API_BASE_URL + path, { signal: controller.signal });
  } catch (cause) {
    throw new ApiError(
      cause instanceof Error && cause.name === 'AbortError'
        ? '서버가 응답하지 않습니다.'
        : `서버에 연결하지 못했습니다. (${API_BASE_LABEL})`,
    );
  } finally {
    clearTimeout(timer);
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && typeof (payload as { error?: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : `요청이 실패했습니다 (HTTP ${response.status}).`;
    throw new ApiError(message);
  }
  return payload as T;
}

export type RunSummary = {
  runId: string;
  startedAt: string;
  endedAt: string;
  durationMs: number;
  roles: Role[];
  turns: number;
  rejections: number;
  repairs: number;
  fallbacks: number;
  errors: number;
  plan: string | null;
  models: string[];
  inputTokens: number;
  outputTokens: number;
};

export type Overview = {
  budget: {
    limitUsd: number | null;
    approvedCeilingUsd: number;
    spentUsd: number | null;
    committedUsd: number | null;
    calls: number | null;
    ready: boolean;
  };
  server: {
    enabled: boolean;
    keyConfigured: boolean;
    message: string;
    headlineModel: string;
    logBytes: number;
  };
  activity: {
    runsTotal: number;
    runsLast24h: number;
    turnsTotal: number;
    rejections: number;
    repairs: number;
    fallbacks: number;
    errors: number;
    medianDurationMs: number;
    inputTokens: number;
    outputTokens: number;
  };
  daily: { day: string; usd: number; runs: number; turns: number }[];
  recentRuns: RunSummary[];
};

export type RunStep = {
  at: string;
  step: number | null;
  role: Role | null;
  event: string | null;
  approved: boolean | null;
  nextRole: Role | null;
  plan: string | null;
  note: string | null;
  reason: string | null;
  repaired: boolean | null;
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
};

export type JobConfigView = {
  job: string;
  model: string;
  maxOutputTokens: number;
  reasoningEffort: string;
  temperature: number | null;
  inputPerM: number;
  outputPerM: number;
  cachedInputPerM: number;
  supportsImageInput: boolean;
  timeoutMs: number;
};

export type ConfigView = {
  jobs: JobConfigView[];
  limits: Record<string, number>;
  reasoningNote: string;
  models: {
    id: string;
    inputPerM: number;
    outputPerM: number;
    cachedInputPerM: number;
    contextWindow: number;
    maxOutputTokens: number;
    supportsImageInput: boolean;
  }[];
};

export const fetchOverview = () => get<Overview>('/api/admin/overview');
export const fetchRuns = () => get<{ runs: RunSummary[] }>('/api/admin/runs');
export const fetchRun = (runId: string) => get<{ runId: string; steps: RunStep[] }>(`/api/admin/runs/${runId}`);
export const fetchConfig = () => get<ConfigView>('/api/admin/config');

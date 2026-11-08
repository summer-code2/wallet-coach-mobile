import Constants from 'expo-constants';

/**
 * Where the coaching server is, and how to talk to it.
 *
 * The app never holds the OpenAI key. Everything that costs money — the four-role consultation
 * and the 정리하기 helper — happens on the server, which is also where the spend ledger lives.
 * A key shipped inside a React Native bundle is readable by anyone who downloads the app, so the
 * only safe place for it is behind this boundary.
 *
 * Finding the host: a released build is given one with EXPO_PUBLIC_API_BASE_URL. In development
 * there is nothing sensible to hard-code — the phone and the dev machine are on a LAN with an
 * address that changes — so the host is taken from Expo's own `hostUri`, which is the machine
 * already serving this bundle to the phone. That means `npm start` works on a real iPhone with
 * no configuration, which is the whole point.
 */

const DEV_PORT = 4300;

function resolveBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');

  /* hostUri looks like "192.168.0.14:8081" — the Metro host is the dev machine. */
  const hostUri =
    Constants.expoConfig?.hostUri ??
    (Constants.expoGoConfig as { debuggerHost?: string } | undefined)?.debuggerHost ??
    '';
  const host = hostUri.split(':')[0];
  if (host) return 'http://' + host + ':' + DEV_PORT;

  /*
    On web `hostUri` is not always populated by the time this module is evaluated, and guessing
    127.0.0.1 there is actively wrong: the browser may be on a different machine from the server,
    which is exactly the case when the dev server runs inside WSL. The page's own origin is the
    one host known to be reachable from wherever this is running.
  */
  if (typeof window !== 'undefined' && window.location?.hostname) {
    return 'http://' + window.location.hostname + ':' + DEV_PORT;
  }

  // Last resort: a simulator on the same machine as the server.
  return 'http://127.0.0.1:' + DEV_PORT;
}

/**
 * Resolved once, at module load.
 *
 * Deliberately not re-resolved per request: the privacy screen prints this address as "where your
 * category totals go", and a value that could change between the screen saying it and the request
 * making it would make that statement untrue.
 */
export const API_BASE_URL = resolveBaseUrl();

export class ApiError extends Error {}

/** Longer than a page load because a consultation turn waits on a model. */
const TIMEOUT_MS = 40_000;

async function request<T>(path: string, init?: RequestInit, timeoutMs: number = TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(API_BASE_URL + path, {
      ...init,
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    });
  } catch (cause) {
    const aborted = cause instanceof Error && cause.name === 'AbortError';
    throw new ApiError(
      aborted
        ? '서버 응답이 너무 오래 걸려 중단했어요. 잠시 후 다시 시도해 주세요.'
        : '코칭 서버에 연결하지 못했어요. 서버가 켜져 있는지, 폰과 같은 네트워크인지 확인해 주세요. (' +
          API_BASE_URL +
          ')',
    );
  } finally {
    clearTimeout(timer);
  }

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && typeof (payload as { error?: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : '요청이 실패했어요 (HTTP ' + response.status + ').';
    throw new ApiError(message);
  }

  return payload as T;
}

export type AiStatus = {
  enabled: boolean;
  configured: boolean;
  /** The model that writes the report — what the app means when it names "the model". */
  model: string;
  /** Which model each role is on, so the app can show the split rather than imply one model. */
  roleModels?: Record<string, string>;
  spendLimitUsd: number | null;
  /** Settled spend plus anything reserved for a call in flight. What the cap is checked against. */
  reservedUsd: number | null;
  /** The part that actually happened. */
  spentUsd?: number | null;
  calls?: number | null;
  ready: boolean;
  message: string;
};

/** Whether the paid path is actually usable, so the consent switch can tell the truth. */
export const fetchAiStatus = () => request<AiStatus>('/api/ai/status');

export const postConsultTurn = <T>(body: unknown) =>
  request<T>('/api/consult/turn', { method: 'POST', body: JSON.stringify(body) });

export const postCleanupAssist = <T>(body: unknown) =>
  request<T>('/api/cleanup/assist', { method: 'POST', body: JSON.stringify(body) });

/**
 * Is the coaching server there at all?
 *
 * Asked before the first turn of a consultation, with a short fuse. A model turn legitimately
 * takes tens of seconds, so the turn timeout has to be generous — but when the server is simply
 * not reachable (not started, or on a network the phone cannot see, which is what a `--tunnel`
 * session does to a LAN address), waiting 40 seconds to say so reads as a hang. This answers in
 * four, and the error it throws names the address being tried so the user has something to act
 * on rather than a shrug.
 */
const PING_TIMEOUT_MS = 4_000;

export const pingServer = () => request<{ ok: boolean }>('/api/health', undefined, PING_TIMEOUT_MS);

/* ------------------------------------------------------------------ */
/* Reading a statement screenshot                                      */
/* ------------------------------------------------------------------ */

export type VisionRow = {
  kind: 'transaction' | 'categoryTotal' | 'monthTotal';
  date: string | null;
  time: string | null;
  merchant: string | null;
  amount: number | null;
  issuerCategory: string | null;
  label: string | null;
  confidence: number;
};

/**
 * What one slice of a screenshot can cost, and what is left in the budget.
 *
 * Asked before the user is shown the consent screen, so the figure they agree to is the real
 * one rather than something hard-coded here that could drift from the server's price table.
 */
export type VisionQuote = { perSliceUsd: number; remainingUsd: number | null; ready: boolean };

export const fetchVisionQuote = () => request<VisionQuote>('/api/vision/quote', undefined, PING_TIMEOUT_MS);

/**
 * Sends one slice to be read.
 *
 * Longer fuse than a normal request and shorter than a consultation turn: reading an image is
 * slower than a text completion but it is transcription, not deliberation, so a slice that has
 * not come back in fifty seconds is not going to.
 */
const VISION_TIMEOUT_MS = 50_000;

export const postVisionSlice = (slice: { base64: string; sourceImage: number }) =>
  request<{ rows: VisionRow[]; sourceImage: number }>(
    '/api/vision/read',
    { method: 'POST', body: JSON.stringify(slice) },
    VISION_TIMEOUT_MS,
  );

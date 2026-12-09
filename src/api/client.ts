import type { PantryItem, ShoppingItem } from '@/domain/pantry';
import type { ReceiptLine, WeekPlan } from '@/domain/pantry-ai';

import Constants from 'expo-constants';
import { INVITE_CODE } from './invite';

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
    No `hostUri` and a browser: this is the deployed web build, where the coaching server is not
    a separate process on a port at all — it is this same origin, served by `app/api/**+api.ts`
    on EAS Hosting. An empty base leaves every path below relative, which is what reaches it.

    This case used to guess `window.location.hostname:4300`, which was the right answer when the
    only browser here was a developer's own pointed at `expo start --web` — and that one still
    arrives with a `hostUri` and is handled above, so it keeps working unchanged.
  */
  if (typeof window !== 'undefined' && window.location?.origin) return '';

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

/**
 * The same address, in words, for a screen to print.
 *
 * `API_BASE_URL` is deliberately empty in the deployed web build, because there the server *is*
 * this origin. The privacy screen prints the address as "where your category totals go", and an
 * empty string there would turn a true statement into a blank one. So requests read the value
 * above and anything shown to a person reads this.
 */
export const API_BASE_LABEL: string =
  API_BASE_URL || (typeof window !== 'undefined' ? window.location?.origin || '이 서버' : '이 서버');

export class ApiError extends Error {}

/** The public site is open to everyone; the paid coaches are not. Says which half this is. */
export const INVITE_NEEDED = 'AI 상담은 초대 링크로 들어온 분만 쓸 수 있어요. 소비 분석, 코치 탭, 냉장고는 그대로 쓸 수 있어요.';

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
      headers: {
        'Content-Type': 'application/json',
        /* The tester's invite code, when this copy is carrying one. The deployed server spends
           nothing without it; the local server ignores it, because on a LAN the operator
           controls there is nobody to check. */
        ...(INVITE_CODE ? { Authorization: `Bearer ${INVITE_CODE}` } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch (cause) {
    const aborted = cause instanceof Error && cause.name === 'AbortError';
    throw new ApiError(
      aborted
        ? '서버 응답이 너무 오래 걸려 중단했어요. 잠시 후 다시 시도해 주세요.'
        : '코칭 서버에 연결하지 못했어요. 서버가 켜져 있는지, 폰과 같은 네트워크인지 확인해 주세요. (' +
          API_BASE_LABEL +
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
    throw new ApiError(response.status === 401 ? INVITE_NEEDED : message);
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

/**
 * What the screenshots are of.
 *
 * 'statement' is a card company's 이용내역 screen. 'messages' is the phone's own message list,
 * where the approval texts already are. 'summary' is the card app's front page — 이번 달
 * 사용금액 and the breakdown under it, which costs one fingerprint and no menu at all.
 *
 * The three exist because the first asks someone to sign in, find a menu, set a period and
 * capture, before they have decided to trust this app with anything.
 */
export type VisionSource = 'statement' | 'messages' | 'summary';

export const postVisionSlice = (slice: { base64: string; sourceImage: number; source?: VisionSource }) =>
  request<{ rows: VisionRow[]; sourceImage: number }>(
    '/api/vision/read',
    { method: 'POST', body: JSON.stringify(slice) },
    VISION_TIMEOUT_MS,
  );

/* ------------------------------------------------------------------ */
/* 냉장고: receipt and weekly plan                                     */
/* ------------------------------------------------------------------ */

export const postReceipt = (base64: string) =>
  request<{ lines: ReceiptLine[]; costUsd: number }>(
    '/api/pantry/receipt',
    { method: 'POST', body: JSON.stringify({ base64 }) },
    VISION_TIMEOUT_MS,
  );

/**
 * Only what the planner reads — name, amount, place, expiry — so the request carries nothing
 * else the phone happens to store about an item.
 */
export const postWeekPlan = (items: PantryItem[], shopping: ShoppingItem[], today: string) =>
  request<{ plan: WeekPlan }>('/api/pantry/plan', {
    method: 'POST',
    body: JSON.stringify({
      today,
      items: items.map(({ id, name, quantity, unit, place, expires }) => ({ id, name, quantity, unit, place, expires })),
      shopping: shopping.map(({ id, name, done }) => ({ id, name, done })),
    }),
  });

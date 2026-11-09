/**
 * The spend ledger, behind an async interface with two interchangeable backends.
 *
 * Why this file exists at all: the ledger used to be a locked file in `server/.data`, which is
 * the right answer for a process that owns a disk. The deployed build does not own one — it runs
 * on Cloudflare Workers, where `node:fs` is absent — so the guard that stands between a runaway
 * loop and the whole OpenAI balance had to move somewhere both halves can reach.
 *
 * The two backends are deliberately installed by the *caller*, never auto-detected here:
 *
 *   - `server/index.ts` (local `npm run server`) installs the file backend. It imports `node:fs`
 *     itself, so this module never does, and nothing file-shaped is reachable from the deployed
 *     bundle's import graph — which is what keeps Metro from trying to resolve `node:fs` for a
 *     Worker that has no such module.
 *   - the API routes install the Upstash backend from `UPSTASH_REDIS_REST_URL` / `_TOKEN`.
 *
 * With neither installed the in-memory backend below takes over. That is correct for tests and
 * for a one-off script, and it is also the reason `requireDurableLedger()` exists: a *deployed*
 * server that silently fell back to memory would reset its own cap on every cold start, which is
 * the same as having no cap, so the API routes refuse to run rather than accept that.
 */

export type Ledger = {
  /** Settled spend plus whatever is reserved for calls in flight. The cap is checked on this. */
  committedUsd: number;
  /** The part that actually happened, which is what the status screen reports. */
  spentUsd: number;
  calls: number;
};

export const EMPTY_LEDGER: Ledger = { committedUsd: 0, spentUsd: 0, calls: 0 };

/**
 * What a backend has to be able to do.
 *
 * Only two operations, and both are increments rather than writes, because that is the whole
 * concurrency story: two consultations can start in the same millisecond on different machines,
 * and a read-modify-write would let one overwrite the other's reservation. `add` must be atomic
 * per field and must return the new committed total so the caller can decide, from the value it
 * actually produced, whether it has just breached the cap.
 */
export interface LedgerBackend {
  /** Applies the deltas atomically and returns the resulting `committedUsd`. */
  add(scope: string, delta: Partial<Ledger>): Promise<number>;
  read(scope: string): Promise<Ledger>;
}

/** The global scope: every paid call in this project, whoever made it. */
export const GLOBAL = 'global';

/** One tester's running total. Only `spentUsd` is kept per person — see `server/access.ts`. */
export const codeScope = (code: string) => `code:${code}`;

/* ------------------------------------------------------------------ */
/* Backend registration                                               */
/* ------------------------------------------------------------------ */

/**
 * The in-memory fallback.
 *
 * Honest about what it is: a `Map` that dies with the process. Tests want exactly this, and
 * `requireDurableLedger` makes sure a deployment never gets it by accident.
 */
function memoryBackend(): LedgerBackend & { durable: false } {
  const scopes = new Map<string, Ledger>();
  const of = (scope: string) => scopes.get(scope) ?? { ...EMPTY_LEDGER };
  return {
    durable: false,
    async add(scope, delta) {
      const current = of(scope);
      const next: Ledger = {
        committedUsd: Math.max(0, current.committedUsd + (delta.committedUsd ?? 0)),
        spentUsd: Math.max(0, current.spentUsd + (delta.spentUsd ?? 0)),
        calls: Math.max(0, current.calls + (delta.calls ?? 0)),
      };
      scopes.set(scope, next);
      return next.committedUsd;
    },
    async read(scope) {
      return { ...of(scope) };
    },
  };
}

let backend: LedgerBackend & { durable?: boolean } = memoryBackend();

export function setLedgerBackend(next: LedgerBackend & { durable?: boolean }) {
  backend = next;
}

/** Whether the installed backend survives a restart. See `server/access.ts` for why it matters. */
export const isDurableLedger = () => backend.durable === true;

/* ------------------------------------------------------------------ */
/* Upstash Redis over REST                                            */
/* ------------------------------------------------------------------ */

/**
 * Three counters per scope, incremented with `INCRBYFLOAT` / `INCRBY`.
 *
 * Redis is the store rather than a SQL table because the only thing being stored is a number
 * that several requests increment at once, and `INCRBYFLOAT` is that operation exactly — no
 * read, no write, no window between them. Upstash serves it over plain HTTPS, so it works from
 * a Worker with no driver and no connection pool.
 *
 * `/pipeline` is explicitly *not* atomic across its commands, which is fine here: each command
 * is atomic on its own, and the only decision taken on a result — "did this reservation breach
 * the cap?" — is taken on the value the single `INCRBYFLOAT` returned.
 */
export function upstashBackend(url: string, token: string): LedgerBackend & { durable: true } {
  const base = url.replace(/\/+$/, '');
  const key = (scope: string, field: string) => `wc:${scope}:${field}`;

  async function pipeline(commands: (string | number)[][]): Promise<unknown[]> {
    let response: Response;
    try {
      response = await fetch(`${base}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'User-Agent': 'wallet-coach-mobile',
        },
        body: JSON.stringify(commands),
        signal: AbortSignal.timeout(5_000),
        /* 'manual', not 'error'. The intent is the same — never follow a redirect away from
           the host we meant to call — but Cloudflare Workers does not implement the 'error'
           mode and throws a TypeError while the Request is still being constructed, before
           anything is sent. That is what made every model call on the deployed server fail in
           a tenth of a second and fall back to the rule-based turn, while the same code worked
           locally on Node. With 'manual' a redirect comes back as a 3xx the caller rejects. */
        redirect: 'manual',
      });
    } catch {
      /* A ledger we cannot reach must stop the call, not wave it through: the alternative is
         spending against a cap nobody is counting. */
      throw new Error('지출 기록에 접근하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }

    if (!response.ok) {
      console.error(`[ledger] upstash HTTP ${response.status}`);
      throw new Error('지출 기록에 접근하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }

    const payload: unknown = await response.json().catch(() => null);
    if (!Array.isArray(payload) || payload.length !== commands.length) {
      throw new Error('지출 기록 응답을 해석하지 못했습니다.');
    }
    return payload.map((entry) => {
      const row = entry as { result?: unknown; error?: unknown };
      if (row && typeof row.error === 'string') {
        console.error('[ledger] upstash command failed', row.error);
        throw new Error('지출 기록을 갱신하지 못했습니다.');
      }
      return row?.result ?? null;
    });
  }

  /** `INCRBYFLOAT` answers with a bulk string, `GET` with a string or null. Both land here. */
  const amount = (value: unknown) => {
    const parsed = typeof value === 'number' ? value : Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  return {
    durable: true,

    async add(scope, delta) {
      const commands: (string | number)[][] = [];
      /* Ordered so that `committedUsd` — the field the cap is read from — is always first, and
         its post-increment value is therefore `results[0]` whatever else is in the batch. */
      commands.push(['INCRBYFLOAT', key(scope, 'committed'), String(delta.committedUsd ?? 0)]);
      if (delta.spentUsd) commands.push(['INCRBYFLOAT', key(scope, 'spent'), String(delta.spentUsd)]);
      if (delta.calls) commands.push(['INCRBY', key(scope, 'calls'), String(delta.calls)]);

      const results = await pipeline(commands);
      return amount(results[0]);
    },

    async read(scope) {
      const [committed, spent, calls] = await pipeline([
        ['GET', key(scope, 'committed')],
        ['GET', key(scope, 'spent')],
        ['GET', key(scope, 'calls')],
      ]);
      return {
        committedUsd: Math.max(0, amount(committed)),
        spentUsd: Math.max(0, amount(spent)),
        calls: Math.max(0, Math.trunc(amount(calls))),
      };
    },
  };
}

/* ------------------------------------------------------------------ */
/* The operations the rest of the server uses                         */
/* ------------------------------------------------------------------ */

export const readLedger = (scope: string = GLOBAL): Promise<Ledger> => backend.read(scope);

/**
 * Reserves an amount against a cap, atomically.
 *
 * The increment happens first and the decision is taken on its result, so two requests arriving
 * together cannot both see room that only one of them can have. When the result is over the cap
 * the reservation is handed straight back, which means a refusal costs the ledger nothing.
 */
export async function reserve(costUsd: number, limitUsd: number, scope: string = GLOBAL): Promise<number> {
  const committed = await backend.add(scope, { committedUsd: costUsd });
  if (committed > limitUsd) {
    await backend.add(scope, { committedUsd: -costUsd }).catch(() => undefined);
    throw new Error('AI 사용 예산 한도에 도달했습니다.');
  }
  return costUsd;
}

/**
 * Replaces a reservation with what the call actually cost.
 *
 * Called on every outcome. A failure to record must never mask the error the caller is already
 * handling, and leaving the reservation standing errs toward stopping early — so this swallows.
 */
export async function settle(reserved: number, spent: number, scope: string = GLOBAL): Promise<void> {
  try {
    await backend.add(scope, {
      committedUsd: spent - reserved,
      spentUsd: spent,
      calls: spent > 0 ? 1 : 0,
    });
  } catch {
    /* intentionally ignored — see above */
  }
}

/** Adds to one tester's settled total. Used for the per-person cap, never for the hard ceiling. */
export const recordCodeSpend = (code: string, usd: number): Promise<unknown> =>
  usd > 0 ? backend.add(codeScope(code), { spentUsd: usd, calls: 1 }) : Promise.resolve(undefined);

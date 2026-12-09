import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guarded, requireAccess } from '../server/access';
import {
  GLOBAL,
  codeScope,
  readLedger,
  reserve,
  setLedgerBackend,
  upstashBackend,
  type Ledger,
  type LedgerBackend,
} from '../server/ledger';

/**
 * Who may spend, how much each of them gets, and whether the counter that enforces it is real.
 *
 * This is the file to be suspicious of. The $5 ceiling in the provider is tested against a real
 * file in budget.test.ts, but the deployed server has no file: it counts in Redis over HTTP, and
 * nothing here can reach a real Redis. So the wire format is asserted against a fake that answers
 * the way Upstash documents — because a wrong command name or a misread reply would not fail
 * loudly in production, it would quietly stop counting, and a cap nobody counts is not a cap.
 */

/** A backend that keeps the figures in a Map, so a test can assert on what was recorded. */
function fakeBackend(): LedgerBackend & { durable: true; scopes: Map<string, Ledger> } {
  const scopes = new Map<string, Ledger>();
  const of = (scope: string) => scopes.get(scope) ?? { committedUsd: 0, spentUsd: 0, calls: 0 };
  return {
    durable: true,
    scopes,
    async add(scope, delta) {
      const current = of(scope);
      const next = {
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

const ok = async () => new Response(JSON.stringify({ ok: true }), { status: 200 });
const get = (headers: Record<string, string> = {}) =>
  new Request('https://example.test/api/ai/status', { headers });

let backend: ReturnType<typeof fakeBackend>;

beforeEach(() => {
  backend = fakeBackend();
  setLedgerBackend(backend);
  process.env.ACCESS_CODES = 'aaaaaaaaaaaaaaaa,bbbbbbbbbbbbbbbb';
  process.env.ACCESS_CODE_LIMIT_USD = '0.60';
});

afterEach(() => {
  delete process.env.ACCESS_CODES;
  delete process.env.ACCESS_CODE_LIMIT_USD;
  vi.restoreAllMocks();
});

describe('the invite code', () => {
  it('is read from the Authorization header', () => {
    expect(requireAccess(get({ authorization: 'Bearer aaaaaaaaaaaaaaaa' }))).toBe('aaaaaaaaaaaaaaaa');
  });

  it('is also accepted in the query string, so an invite can be one tappable link', () => {
    const request = new Request('https://example.test/api/ai/status?code=bbbbbbbbbbbbbbbb');
    expect(requireAccess(request)).toBe('bbbbbbbbbbbbbbbb');
  });

  it('refuses a request with no code', async () => {
    const response = await guarded(ok)(get());
    expect(response.status).toBe(401);
  });

  it('refuses a code that is not on the list', async () => {
    const response = await guarded(ok)(get({ authorization: 'Bearer cccccccccccccccc' }));
    expect(response.status).toBe(401);
  });

  it('lets a listed code through', async () => {
    const response = await guarded(ok)(get({ authorization: 'Bearer aaaaaaaaaaaaaaaa' }));
    expect(response.status).toBe(200);
  });

  /*
    Fails closed rather than open. A deployment that forgot ACCESS_CODES would otherwise be an
    unauthenticated server in front of a paid key, which is the one outcome worth refusing to
    start for.
  */
  it('closes the server when no codes are configured at all', async () => {
    delete process.env.ACCESS_CODES;
    const response = await guarded(ok)(get({ authorization: 'Bearer aaaaaaaaaaaaaaaa' }));
    expect(response.status).toBe(503);
  });

  it('refuses to serve on a ledger that does not survive a restart', async () => {
    /* The in-memory fallback. A cap that forgets its total on every cold start is not a cap. */
    setLedgerBackend({ ...fakeBackend(), durable: false });
    const response = await guarded(ok)(get({ authorization: 'Bearer aaaaaaaaaaaaaaaa' }));
    expect(response.status).toBe(503);
  });
});

/*
  Running with the limit kept somewhere else — a hard monthly cap on the OpenAI project — rather
  than counted here. It has to be asked for by name, and it has to keep asking for a code: the
  codes are a list in the environment and need no storage, so losing the ledger is no reason to
  stop checking who is calling.
*/
describe('unmetered mode', () => {
  beforeEach(() => {
    setLedgerBackend({ ...fakeBackend(), durable: false });
  });

  afterEach(() => {
    delete process.env.ALLOW_UNMETERED_SPEND;
  });

  it('is off unless asked for by name', async () => {
    process.env.ALLOW_UNMETERED_SPEND = 'please';
    const response = await guarded(ok)(get({ authorization: 'Bearer aaaaaaaaaaaaaaaa' }));
    expect(response.status).toBe(503);
  });

  it('serves a paid route once it is on', async () => {
    process.env.ALLOW_UNMETERED_SPEND = 'true';
    const response = await guarded(ok)(get({ authorization: 'Bearer aaaaaaaaaaaaaaaa' }));
    expect(response.status).toBe(200);
  });

  it('still refuses a caller with no invite code', async () => {
    process.env.ALLOW_UNMETERED_SPEND = 'true';
    const response = await guarded(ok)(get());
    expect(response.status).toBe(401);
  });

  /* The honest consequence, pinned so nobody later reads the allowance as enforced here. */
  it('does not apply a per-tester allowance, because there is nowhere to count one', async () => {
    process.env.ALLOW_UNMETERED_SPEND = 'true';
    const spender = vi.fn(ok);

    const response = await guarded(spender)(get({ authorization: 'Bearer aaaaaaaaaaaaaaaa' }));

    expect(response.status).toBe(200);
    expect(spender).toHaveBeenCalled();
  });
});

describe("one tester's allowance", () => {
  it('stops them once they have spent it, before the call rather than after', async () => {
    backend.scopes.set(codeScope('aaaaaaaaaaaaaaaa'), { committedUsd: 0, spentUsd: 0.6, calls: 12 });
    const handler = vi.fn(ok);

    const response = await guarded(handler)(get({ authorization: 'Bearer aaaaaaaaaaaaaaaa' }));

    expect(response.status).toBe(402);
    expect(handler).not.toHaveBeenCalled();
  });

  it('does not stop a different tester', async () => {
    backend.scopes.set(codeScope('aaaaaaaaaaaaaaaa'), { committedUsd: 0, spentUsd: 0.6, calls: 12 });
    const response = await guarded(ok)(get({ authorization: 'Bearer bbbbbbbbbbbbbbbb' }));
    expect(response.status).toBe(200);
  });

  it('charges what the request actually spent to the code that made it', async () => {
    const spender = async () => {
      // What a paid call does to the global ledger: settles real spend against it.
      await backend.add(GLOBAL, { spentUsd: 0.042, calls: 1 });
      return ok();
    };

    await guarded(spender)(get({ authorization: 'Bearer aaaaaaaaaaaaaaaa' }));

    expect((await readLedger(codeScope('aaaaaaaaaaaaaaaa'))).spentUsd).toBeCloseTo(0.042, 6);
  });

  it('charges a free route nothing', async () => {
    await guarded(ok, { paid: false })(get({ authorization: 'Bearer aaaaaaaaaaaaaaaa' }));
    expect((await readLedger(codeScope('aaaaaaaaaaaaaaaa'))).spentUsd).toBe(0);
  });
});

describe('reserving against a cap', () => {
  it('lets a reservation that fits stand', async () => {
    await reserve(0.027, 5);
    expect((await readLedger(GLOBAL)).committedUsd).toBeCloseTo(0.027, 6);
  });

  /*
    The increment happens before the decision, so two requests arriving together cannot both see
    room that only one of them can have. Which means a refusal has to hand the money back — if it
    did not, every refused call would permanently eat its own worst case out of the ceiling and
    the budget would close itself over an afternoon of failures.
  */
  it('hands a refused reservation straight back', async () => {
    await reserve(4.9, 5);
    await expect(reserve(0.5, 5)).rejects.toThrow(/예산 한도/);
    expect((await readLedger(GLOBAL)).committedUsd).toBeCloseTo(4.9, 6);
  });
});

describe('the Redis-backed ledger', () => {
  const credentials = ['https://example.upstash.io', 'token-not-real'] as const;

  /** Answers a `/pipeline` POST the way Upstash documents: one `{ result }` per command, in order. */
  const fakeUpstash = (results: unknown[]) =>
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(JSON.stringify(results.map((result) => ({ result }))), { status: 200 }),
    );

  it('reserves with INCRBYFLOAT and reads the new total back out', async () => {
    const fetchMock = fakeUpstash(['0.027']);
    const ledger = upstashBackend(...credentials);

    expect(await ledger.add(GLOBAL, { committedUsd: 0.027 })).toBeCloseTo(0.027, 6);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://example.upstash.io/pipeline');
    expect(JSON.parse(String(init.body))).toEqual([['INCRBYFLOAT', 'wc:global:committed', '0.027']]);
  });

  /* Redis answers INCRBYFLOAT with a bulk string. Reading it as one is the whole reason this
     test exists: `"0.027" > 5` is false in JavaScript, so a missed parse would mean a ceiling
     that never trips. */
  it('treats the string reply as a number', async () => {
    fakeUpstash(['6.5']);
    const ledger = upstashBackend(...credentials);
    expect(await ledger.add(GLOBAL, { committedUsd: 0.5 })).toBe(6.5);
  });

  it('settles spend and the call count in one batch', async () => {
    const fetchMock = fakeUpstash(['0.005', '0.005', 1]);
    const ledger = upstashBackend(...credentials);

    await ledger.add(GLOBAL, { committedUsd: -0.022, spentUsd: 0.005, calls: 1 });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual([
      ['INCRBYFLOAT', 'wc:global:committed', '-0.022'],
      ['INCRBYFLOAT', 'wc:global:spent', '0.005'],
      ['INCRBY', 'wc:global:calls', '1'],
    ]);
  });

  it('reads a scope that has never been written as zero rather than as NaN', async () => {
    fakeUpstash([null, null, null]);
    const ledger = upstashBackend(...credentials);
    expect(await ledger.read(GLOBAL)).toEqual({ committedUsd: 0, spentUsd: 0, calls: 0 });
  });

  /* A ledger we cannot reach must stop the call. Waving it through would mean spending against
     a cap nobody is counting, which is the failure this whole file exists to prevent. */
  it('throws when the store is unreachable instead of allowing the spend', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network down'));
    const ledger = upstashBackend(...credentials);
    await expect(ledger.read(GLOBAL)).rejects.toThrow(/지출 기록/);
  });

  it('throws when the store answers with an error', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('nope', { status: 401 }));
    const ledger = upstashBackend(...credentials);
    await expect(ledger.read(GLOBAL)).rejects.toThrow(/지출 기록/);
  });
});

describe('open access (OPEN_ACCESS=true)', () => {
  afterEach(() => {
    delete process.env.OPEN_ACCESS;
    delete process.env.OPEN_ACCESS_HOURLY_LIMIT;
  });

  it('serves a request with no code', async () => {
    process.env.OPEN_ACCESS = 'true';
    const response = await guarded(ok)(get({ 'cf-connecting-ip': '10.0.0.1' }));
    expect(response.status).toBe(200);
  });

  it('still charges a valid code to that code', () => {
    process.env.OPEN_ACCESS = 'true';
    expect(requireAccess(get({ authorization: 'Bearer aaaaaaaaaaaaaaaa' }))).toBe('aaaaaaaaaaaaaaaa');
  });

  it('throttles one address after the hourly limit', async () => {
    process.env.OPEN_ACCESS = 'true';
    process.env.OPEN_ACCESS_HOURLY_LIMIT = '2';
    const handler = guarded(ok);
    const from = { 'cf-connecting-ip': '10.0.0.77' };
    expect((await handler(get(from))).status).toBe(200);
    expect((await handler(get(from))).status).toBe(200);
    expect((await handler(get(from))).status).toBe(429);
    expect((await handler(get({ 'cf-connecting-ip': '10.0.0.78' }))).status).toBe(200);
  });

  it('stays closed without the flag', async () => {
    expect((await guarded(ok)(get())).status).toBe(401);
  });
});

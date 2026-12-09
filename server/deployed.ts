import { codeScope, isDurableLedger, readLedger, setLedgerBackend, upstashBackend } from './ledger';
import { guarded, requireAccess } from './access';
import * as routes from './routes';

/**
 * The deployed server's wiring: everything that is true on EAS Hosting and nowhere else.
 *
 * Each `app/api/**+api.ts` file is two lines because all of it is here — the storage backend,
 * the invite-code check, and the per-tester allowance. Keeping it in one module rather than
 * repeated across six route files means there is one place to look when asking "what guards the
 * key", and one place that can be wrong.
 */

let installed = false;

/**
 * Installs the Redis-backed ledger, once per isolate.
 *
 * Called at the top of every handler rather than at module scope: a Worker evaluates modules
 * before it has necessarily been given its environment, and an `import`-time read of
 * `process.env` is the kind of thing that works in development and returns undefined in
 * production. Doing it per request costs one boolean check.
 *
 * Nothing is installed when the credentials are missing, which leaves the in-memory fallback in
 * place — and `guarded` refuses to serve on that, so a misconfigured deployment fails closed
 * with a message instead of running without a spend cap.
 */
function bootstrap() {
  if (installed) return;
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && token) setLedgerBackend(upstashBackend(url, token));
  installed = true;
}

const entry =
  (handler: (request: Request) => Promise<Response>) =>
  async (request: Request): Promise<Response> => {
    bootstrap();
    return handler(request);
  };

/**
 * Reachability, with no code required.
 *
 * The app pings this before it has anything to present — it is what distinguishes "the server
 * is not there" from "your code is wrong", and the two need different words on screen.
 */
export const health = entry(async (request) =>
  request.method === 'OPTIONS' ? routes.preflight() : routes.health(),
);

/** Free to call, but still behind a code: it reports the project's budget. */
export const aiStatus = entry(guarded(routes.aiStatus, { paid: false }));

export const consultTurn = entry(guarded(routes.consultTurn));
export const cleanupAssist = entry(guarded(routes.cleanupAssist));
export const visionRead = entry(guarded(routes.visionRead));
export const pantryReceipt = entry(guarded(routes.pantryReceipt));
export const pantryPlan = entry(guarded(routes.pantryPlan));

/**
 * The import quote, narrowed to what *this* tester has left.
 *
 * `routes.visionQuote` reports the project's remaining budget, which is the right answer for the
 * operator running this locally and the wrong one for a tester: the app decides from this figure
 * whether an import may start, and a tester whose own allowance is gone would be shown a healthy
 * number and then refused mid-import. Clamping it here keeps that decision honest without
 * teaching the shared route about invite codes.
 */
export const visionQuote = entry(
  guarded(async (request) => {
    const response = await routes.visionQuote();

    /* Nowhere to keep a running total means there is no per-tester figure to report, and
       inventing one from a counter that resets on every cold start would be worse than
       reporting none: the app would show an allowance that is not being enforced. */
    if (!isDurableLedger()) return response;

    try {
      const code = requireAccess(request);
      const limit = Number(process.env.ACCESS_CODE_LIMIT_USD ?? '0.6');
      const { spentUsd } = await readLedger(codeScope(code));
      const codeRemaining = Math.max(0, (Number.isFinite(limit) && limit > 0 ? limit : 0.6) - spentUsd);

      const quote = (await response.json()) as { remainingUsd: number | null; [key: string]: unknown };
      const remainingUsd =
        quote.remainingUsd === null ? codeRemaining : Math.min(quote.remainingUsd, codeRemaining);
      return routes.json(200, { ...quote, remainingUsd, codeRemainingUsd: codeRemaining });
    } catch {
      /* The unclamped quote is still a usable answer, and the paid routes enforce the allowance
         regardless, so a failure here must not cost the caller their import. */
      return response;
    }
  }, { paid: false }),
);

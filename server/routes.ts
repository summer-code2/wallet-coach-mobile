import { AiError, getAiStatus } from './ai/provider';
import { readSlice, sliceCostUsd, type VisionSlice, type VisionSource } from './ai/vision';
import { AssistError, runAssist } from './ai/assist';
import {
  PantryRequestError,
  planWeek,
  readReceipt,
  receiptCostUsd,
  sanitizePlanRequest,
  sanitizeReceiptRequest,
} from './ai/pantry';
import { runTurn } from './agents/run';
import { InputError } from '../src/domain/agents/sanitize';

/**
 * The server's public API, written once as Web `Request` → `Response` handlers.
 *
 * Two transports serve these. `server/index.ts` adapts `node:http` onto them for local
 * development, and `app/api/**+api.ts` exposes them on EAS Hosting. Writing them in the Web
 * shape rather than Node's is what lets both do that without a second copy of the validation —
 * and the validation is the part that must not drift, because it is what stops a malformed body
 * reaching a paid model call.
 *
 * None of these handlers checks who is calling. That is `server/access.ts`, applied by the
 * deployed transport only: the local server binds to a LAN the operator controls, while the
 * deployed one is on the open internet in front of a real OpenAI key.
 */

/** Generous enough for a whole blackboard, small enough that nothing can flood memory. */
const MAX_BODY_BYTES = 256 * 1024;

/**
 * The image route needs its own, larger ceiling.
 *
 * One slice is a downscaled JPEG, base64'd — a few hundred KB. The blackboard limit above would
 * reject the first one, and raising that limit for every route would let a malformed consult
 * body tie up eight megabytes of memory. So the cap is per route and this one is only reachable
 * by the endpoint that genuinely carries a picture.
 */
const MAX_IMAGE_BODY_BYTES = 8 * 1024 * 1024;

/**
 * CORS is open, and that is now a decision rather than an inherited default.
 *
 * The deployed web app is served from the same origin as these routes, so it needs none of this.
 * What needs it is the phone build pointed at the deployed server, and a browser opened against
 * a preview deployment. There is no cookie and no session to steal with a cross-origin request —
 * the credential is an invite code the caller has to put in a header, which another site cannot
 * read out of this origin's storage.
 */
export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
};

export const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders,
    },
  });

export const preflight = (): Response => new Response(null, { status: 204, headers: corsHeaders });

/**
 * Reads a JSON body, refusing one that is too big.
 *
 * `Content-Length` is checked first so an oversized body can be refused without being read, and
 * the decoded length is checked after, because a chunked request arrives without that header.
 */
async function readJsonBody(request: Request, cap = MAX_BODY_BYTES): Promise<unknown> {
  const declared = Number(request.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > cap) throw new SyntaxError('본문이 너무 큽니다.');

  const text = await request.text();
  if (text.length > cap) throw new SyntaxError('본문이 너무 큽니다.');
  return JSON.parse(text);
}

export const health = async (): Promise<Response> => json(200, { ok: true, service: 'wallet-coach-mobile' });

/** Budget and availability, read fresh on every request so the UI never shows a stale figure. */
export const aiStatus = async (): Promise<Response> => json(200, await getAiStatus());

export async function consultTurn(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await readJsonBody(request);
  } catch {
    return json(400, { error: '요청 본문을 읽지 못했습니다.' });
  }
  try {
    return json(200, await runTurn(body));
  } catch (error) {
    // A malformed blackboard is the caller's problem and is reported as such. Anything else is
    // logged server-side and answered generically, so internals do not leak to the phone.
    if (error instanceof InputError) return json(400, { error: error.message });
    console.error('[consult/turn]', error);
    return json(500, { error: '상담을 진행하지 못했습니다. 잠시 후 다시 시도해 주세요.' });
  }
}

export async function cleanupAssist(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await readJsonBody(request);
  } catch {
    return json(400, { error: '요청 본문을 읽지 못했습니다.' });
  }
  try {
    return json(200, await runAssist(body));
  } catch (error) {
    if (error instanceof AssistError) return json(400, { error: error.message });
    if (error instanceof AiError) return json(502, { error: error.message });
    console.error('[cleanup/assist]', error);
    return json(500, { error: '정리 도우미를 실행하지 못했습니다.' });
  }
}

/**
 * Reading one slice of a statement screenshot.
 *
 * One slice per request on purpose. A long capture becomes six or seven of these, and sending
 * them together would mean one timeout loses the lot and one oversized body is rejected
 * whole; separately, the phone can show progress, keep what already succeeded, and stop the
 * moment the budget says no. The image is never written anywhere — it exists in this body and
 * in the outbound call, and nowhere else.
 */
export async function visionRead(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await readJsonBody(request, MAX_IMAGE_BODY_BYTES);
  } catch {
    return json(400, { error: '이미지를 읽지 못했습니다. 더 작게 잘라 보내주세요.' });
  }

  const slice = body as Partial<VisionSlice>;
  if (typeof slice?.base64 !== 'string' || !slice.base64 || !/^[A-Za-z0-9+/=]+$/.test(slice.base64)) {
    return json(400, { error: '이미지 형식이 올바르지 않습니다.' });
  }
  const sourceImage = Number.isInteger(slice.sourceImage) ? Number(slice.sourceImage) : 0;
  /* An unknown value falls back to the statement prompt rather than being refused: a client
     one version ahead must not break the import, and the statement prompt is the safe default
     in the sense that it under-reads a message list rather than inventing rows from it. */
  const source: VisionSource =
    slice.source === 'messages' || slice.source === 'summary' ? slice.source : 'statement';

  try {
    const { rows, meta } = await readSlice({ base64: slice.base64, sourceImage, source });
    return json(200, { rows, meta, sourceImage });
  } catch (error) {
    if (error instanceof AiError) return json(502, { error: error.message });
    // Never the error object: it can carry the request body, and the body is the picture.
    console.error('[vision/read] unexpected failure');
    return json(500, { error: '이미지를 인식하지 못했습니다.' });
  }
}

/** What one slice can cost, so the app can price an import before the user agrees to it. */
export async function visionQuote(): Promise<Response> {
  const status = await getAiStatus();
  return json(200, {
    perSliceUsd: sliceCostUsd(),
    remainingUsd:
      status.spendLimitUsd !== null && status.reservedUsd !== null
        ? Math.max(0, status.spendLimitUsd - status.reservedUsd)
        : null,
    ready: status.ready,
  });
}

/**
 * Reading a grocery receipt into inventory lines.
 *
 * Same handling as `visionRead`: the image rides in this body, goes into one outbound call and
 * is dropped. Errors are logged without the body, which is a photo of someone's shopping.
 */
export async function pantryReceipt(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await readJsonBody(request, MAX_IMAGE_BODY_BYTES);
  } catch {
    return json(400, { error: '사진을 읽지 못했습니다. 더 작게 줄여 다시 보내주세요.' });
  }
  try {
    const { base64 } = sanitizeReceiptRequest(body);
    const { lines, meta } = await readReceipt(base64);
    return json(200, { lines, meta, costUsd: receiptCostUsd() });
  } catch (error) {
    if (error instanceof PantryRequestError) return json(400, { error: error.message });
    if (error instanceof AiError) return json(502, { error: error.message });
    console.error('[pantry/receipt] unexpected failure');
    return json(500, { error: '영수증을 인식하지 못했습니다.' });
  }
}

/** This week's shopping and what to eat first, from the inventory the phone sends. */
export async function pantryPlan(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await readJsonBody(request);
  } catch {
    return json(400, { error: '요청 본문을 읽지 못했습니다.' });
  }
  try {
    const { plan, meta } = await planWeek(sanitizePlanRequest(body));
    return json(200, { plan, meta });
  } catch (error) {
    if (error instanceof PantryRequestError) return json(400, { error: error.message });
    if (error instanceof AiError) return json(502, { error: error.message });
    console.error('[pantry/plan]', error);
    return json(500, { error: '장보기 추천을 만들지 못했습니다.' });
  }
}

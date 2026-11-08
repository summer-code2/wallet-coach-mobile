import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';

/**
 * The coaching server for the mobile app.
 *
 * It exists for one reason: the OpenAI key must not be in the app bundle. A React Native bundle
 * is a downloadable JavaScript file, so a key inside it is a published key — no amount of
 * obfuscation changes that. Everything that costs money happens here, behind three endpoints,
 * and the phone sends only what the user consented to send.
 *
 * It is a *copy* of the original project's three Next.js route handlers, not a reference to them.
 * The original at /root/wallet-coach keeps its own code, its own .env.local and its own spend
 * ledger, and nothing here reads or writes any of those files. The analysis and agent logic is
 * shared with the app through ../src/domain, which is pure TypeScript with no filesystem access —
 * that is why the same code can run in both places.
 *
 * Deliberately `node:http` with no framework: three routes and a JSON body do not need one, and
 * every dependency is one more thing that can fail to install on the machine this has to run on.
 */

import { AiError, getAiStatus } from './ai/provider';
import { readSlice, sliceCostUsd, type VisionSlice } from './ai/vision';
import { adminConfig, adminOverview, adminRun, adminRuns } from './admin';
import { AssistError, runAssist } from './ai/assist';
import { runTurn } from './agents/run';
import { InputError } from '../src/domain/agents/sanitize';

/**
 * Environment, read from this folder and nowhere else.
 *
 * Every `process.env` lookup downstream happens inside a function rather than at import time, so
 * setting these here — before the server accepts a request — is early enough.
 *
 * The two state paths are pinned absolute on purpose. Left relative they would resolve against
 * the working directory, and running this from /root/wallet-coach by mistake would have it
 * writing the *original's* spend ledger — the one file this project must never touch.
 */
function prepareEnvironment() {
  loadEnv({ path: resolve(__dirname, '.env'), quiet: true });
  process.env.AI_BUDGET_FILE ??= resolve(__dirname, '.data/ai-budget.json');
  process.env.AI_TRACE_FILE ??= resolve(__dirname, '.data/agent-trace.log');
}

const PORT = Number(process.env.PORT ?? 4300);
/** 0.0.0.0 so a phone on the same network can reach it; see README for the WSL case. */
const HOST = process.env.HOST ?? '0.0.0.0';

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

const json = (response: ServerResponse, status: number, body: unknown) => {
  const text = JSON.stringify(body);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
  });
  response.end(text);
};

async function readJsonBody(request: IncomingMessage, cap = MAX_BODY_BYTES): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += (chunk as Buffer).length;
    if (size > cap) throw new SyntaxError('본문이 너무 큽니다.');
    chunks.push(chunk as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function handle(request: IncomingMessage, response: ServerResponse) {
  const path = (request.url ?? '/').split('?')[0];

  /*
    CORS is open because the only clients are this app and a browser on the developer's own LAN,
    and there is no cookie, session or credential to steal with a cross-origin request — the
    server holds no user state at all. What it does hold is a spend budget, which is why the hard
    dollar ceiling lives in the provider rather than in an access check.
  */
  response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  response.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  if (request.method === 'OPTIONS') {
    response.writeHead(204);
    response.end();
    return;
  }

  if (path === '/api/health' && request.method === 'GET') {
    return json(response, 200, { ok: true, service: 'wallet-coach-mobile' });
  }

  /** Budget and availability, read fresh on every request so the UI never shows a stale figure. */
  if (path === '/api/ai/status' && request.method === 'GET') {
    return json(response, 200, getAiStatus());
  }

  if (path === '/api/consult/turn' && request.method === 'POST') {
    let body: unknown;
    try {
      body = await readJsonBody(request);
    } catch {
      return json(response, 400, { error: '요청 본문을 읽지 못했습니다.' });
    }
    try {
      return json(response, 200, await runTurn(body));
    } catch (error) {
      // A malformed blackboard is the caller's problem and is reported as such. Anything else is
      // logged server-side and answered generically, so internals do not leak to the phone.
      if (error instanceof InputError) return json(response, 400, { error: error.message });
      console.error('[consult/turn]', error);
      return json(response, 500, { error: '상담을 진행하지 못했습니다. 잠시 후 다시 시도해 주세요.' });
    }
  }

  if (path === '/api/cleanup/assist' && request.method === 'POST') {
    let body: unknown;
    try {
      body = await readJsonBody(request);
    } catch {
      return json(response, 400, { error: '요청 본문을 읽지 못했습니다.' });
    }
    try {
      return json(response, 200, await runAssist(body));
    } catch (error) {
      if (error instanceof AssistError) return json(response, 400, { error: error.message });
      if (error instanceof AiError) return json(response, 502, { error: error.message });
      console.error('[cleanup/assist]', error);
      return json(response, 500, { error: '정리 도우미를 실행하지 못했습니다.' });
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
  if (path === '/api/vision/read' && request.method === 'POST') {
    let body: unknown;
    try {
      body = await readJsonBody(request, MAX_IMAGE_BODY_BYTES);
    } catch {
      return json(response, 400, { error: '이미지를 읽지 못했습니다. 더 작게 잘라 보내주세요.' });
    }

    const slice = body as Partial<VisionSlice>;
    if (typeof slice?.base64 !== 'string' || !slice.base64 || !/^[A-Za-z0-9+/=]+$/.test(slice.base64)) {
      return json(response, 400, { error: '이미지 형식이 올바르지 않습니다.' });
    }
    const sourceImage = Number.isInteger(slice.sourceImage) ? Number(slice.sourceImage) : 0;

    try {
      const { rows, meta } = await readSlice({ base64: slice.base64, sourceImage });
      return json(response, 200, { rows, meta, sourceImage });
    } catch (error) {
      if (error instanceof AiError) return json(response, 502, { error: error.message });
      // Never the error object: it can carry the request body, and the body is the picture.
      console.error('[vision/read] unexpected failure');
      return json(response, 500, { error: '이미지를 인식하지 못했습니다.' });
    }
  }

  /** What one slice can cost, so the app can price an import before the user agrees to it. */
  if (path === '/api/vision/quote' && request.method === 'GET') {
    const status = getAiStatus();
    return json(response, 200, {
      perSliceUsd: sliceCostUsd(),
      remainingUsd:
        status.spendLimitUsd !== null && status.reservedUsd !== null
          ? Math.max(0, status.spendLimitUsd - status.reservedUsd)
          : null,
      ready: status.ready,
    });
  }

  /*
    The admin console's data.

    Read-only, every one of them, and none of them can reach user data because this process
    never receives any: no merchant name, no transaction row, no statement image is retained
    past the request that carried it. What these expose is the operator's own system — spend,
    configuration, and the run log — on a server that binds to a LAN the operator controls.

    That is the whole access story, and it is deliberately not dressed up as more. There is no
    login here, because a login that guards a dev server on your own Wi-Fi is theatre, and
    theatre is worse than an honest README line: do not expose this port to the internet.
  */
  if (path === '/api/admin/overview' && request.method === 'GET') {
    return json(response, 200, adminOverview());
  }

  if (path === '/api/admin/runs' && request.method === 'GET') {
    return json(response, 200, adminRuns());
  }

  if (path.startsWith('/api/admin/runs/') && request.method === 'GET') {
    const runId = decodeURIComponent(path.slice('/api/admin/runs/'.length));
    // A run id is a UUID the server generated; anything else is not worth a filesystem read.
    if (!/^[\w-]{1,64}$/.test(runId)) return json(response, 400, { error: '잘못된 실행 번호입니다.' });
    const run = adminRun(runId);
    return run ? json(response, 200, run) : json(response, 404, { error: '그런 실행 기록이 없습니다.' });
  }

  if (path === '/api/admin/config' && request.method === 'GET') {
    return json(response, 200, adminConfig());
  }

  return json(response, 404, { error: '없는 경로입니다.' });
}

/** Every address a phone could use, printed at startup so nobody has to go looking for it. */
function lanAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .flatMap((entry) => (entry && entry.family === 'IPv4' && !entry.internal ? [entry.address] : []));
}

function main() {
  prepareEnvironment();

  const server = createServer((request, response) => {
    void handle(request, response).catch((error: unknown) => {
      console.error('[server] unhandled', error);
      if (!response.headersSent) json(response, 500, { error: '요청을 처리하지 못했습니다.' });
    });
  });

  server.listen(PORT, HOST, () => {
    const status = getAiStatus();
    const money = (value: number | null, digits: number) => (value === null ? '확인 불가' : '$' + value.toFixed(digits));
    console.log('지갑 닫을 시간 — 모바일 코칭 서버');
    console.log('  listening      http://' + HOST + ':' + PORT);
    for (const address of lanAddresses()) console.log('  phone can use  http://' + address + ':' + PORT);
    console.log('  model          ' + status.model);
    console.log('  budget         ' + money(status.reservedUsd, 4) + ' / ' + money(status.spendLimitUsd, 2));
    console.log('  AI ready       ' + status.ready + '  (' + status.message + ')');
    console.log('  ledger         ' + process.env.AI_BUDGET_FILE);
  });
}

main();

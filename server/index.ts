import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';

/**
 * The coaching server for the mobile app, as it runs on the developer's own machine.
 *
 * It exists for one reason: the OpenAI key must not be in the app bundle. A React Native bundle
 * is a downloadable JavaScript file, so a key inside it is a published key — no amount of
 * obfuscation changes that. Everything that costs money happens behind these endpoints, and the
 * phone sends only what the user consented to send.
 *
 * What this file is *not*, any more, is the only way to serve them. The handlers moved to
 * `server/routes.ts` as Web `Request` → `Response` functions, and `app/api/**+api.ts` serves the
 * same ones on EAS Hosting; this file is now a `node:http` adapter onto them plus the two things
 * that are only true locally — the file-backed spend ledger and trace log, installed below, and
 * the admin console's routes, which are deliberately not deployed.
 *
 * It is a *copy* of the original project's route handlers, not a reference to them. The original
 * at /root/wallet-coach keeps its own code, its own .env.local and its own spend ledger, and
 * nothing here reads or writes any of those files. The analysis and agent logic is shared with
 * the app through ../src/domain, which is pure TypeScript with no filesystem access — that is
 * why the same code can run in both places.
 */

import { adminConfig, adminOverview, adminRun, adminRuns } from './admin';
import { getAiStatus } from './ai/provider';
import { setTraceSink } from './ai/trace';
import { fileTraceSink } from './trace-file';
import { fileBackend } from './ledger-file';
import { setLedgerBackend } from './ledger';
import * as routes from './routes';

/**
 * Environment, read from this folder and nowhere else.
 *
 * Every `process.env` lookup downstream happens inside a function rather than at import time, so
 * setting these here — before the server accepts a request — is early enough.
 *
 * The two state paths are pinned absolute on purpose. Left relative they would resolve against
 * the working directory, and running this from /root/wallet-coach by mistake would have it
 * writing the *original's* spend ledger — the one file this project must never touch.
 *
 * The two `set…` calls are what make this process the file-backed one. Without them the ledger
 * would be in memory and the trace would go nowhere: that is exactly the configuration the
 * deployed Worker runs, and it is why neither module reaches for a filesystem on its own.
 */
function prepareEnvironment() {
  loadEnv({ path: resolve(__dirname, '.env'), quiet: true });
  process.env.AI_BUDGET_FILE ??= resolve(__dirname, '.data/ai-budget.json');
  process.env.AI_TRACE_FILE ??= resolve(__dirname, '.data/agent-trace.log');
  setLedgerBackend(fileBackend());
  setTraceSink(fileTraceSink());
}

/* Read after `prepareEnvironment()` has loaded server/.env, so a PORT there is honoured. */
let PORT = 4300;
/** 0.0.0.0 so a phone on the same network can reach it; see README for the WSL case. */
let HOST = '0.0.0.0';

/** The outer limit on a request body. Each route applies its own, smaller one — see routes.ts. */
const MAX_REQUEST_BYTES = 8 * 1024 * 1024;

/* ------------------------------------------------------------------ */
/* node:http ↔ Web                                                    */
/* ------------------------------------------------------------------ */

async function collectBody(request: IncomingMessage): Promise<Buffer | undefined> {
  if (request.method === 'GET' || request.method === 'HEAD') return undefined;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += (chunk as Buffer).length;
    if (size > MAX_REQUEST_BYTES) throw new Error('본문이 너무 큽니다.');
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

async function toWebRequest(request: IncomingMessage): Promise<Request> {
  const host = request.headers.host ?? `${HOST}:${PORT}`;
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (typeof value === 'string') headers.set(name, value);
    else if (Array.isArray(value)) headers.set(name, value.join(', '));
  }
  const body = await collectBody(request);
  return new Request(`http://${host}${request.url ?? '/'}`, {
    method: request.method ?? 'GET',
    headers,
    /* `Uint8Array` rather than the `Buffer` itself: both carry the same bytes, and only the
       former is a `BodyInit` the Web `Request` constructor accepts. */
    ...(body && body.length > 0 ? { body: new Uint8Array(body) } : {}),
  });
}

async function send(response: ServerResponse, result: Response) {
  const text = await result.text();
  const headers: Record<string, string> = {};
  result.headers.forEach((value, name) => {
    headers[name] = value;
  });
  headers['Content-Length'] = String(Buffer.byteLength(text));
  response.writeHead(result.status, headers);
  response.end(text);
}

/* ------------------------------------------------------------------ */
/* Routing                                                            */
/* ------------------------------------------------------------------ */

/**
 * The admin console's data.
 *
 * Read-only, every one of them, and none of them can reach user data because this process
 * never receives any: no merchant name, no transaction row, no statement image is retained
 * past the request that carried it. What these expose is the operator's own system — spend,
 * configuration, and the run log — on a server that binds to a LAN the operator controls.
 *
 * That is the whole access story, and it is deliberately not dressed up as more. There is no
 * login here, because a login that guards a dev server on your own Wi-Fi is theatre, and
 * theatre is worse than an honest README line: do not expose this port to the internet.
 *
 * Which is also why these four are absent from `app/api/` and the deployed server answers 404
 * for them. The console reads a trace file, and the deployed build has no file to read.
 */
async function adminRoute(path: string, method: string): Promise<Response | null> {
  if (method !== 'GET') return null;

  if (path === '/api/admin/overview') return routes.json(200, await adminOverview());
  if (path === '/api/admin/runs') return routes.json(200, adminRuns());
  if (path === '/api/admin/config') return routes.json(200, adminConfig());

  if (path.startsWith('/api/admin/runs/')) {
    const runId = decodeURIComponent(path.slice('/api/admin/runs/'.length));
    // A run id is a UUID the server generated; anything else is not worth a filesystem read.
    if (!/^[\w-]{1,64}$/.test(runId)) return routes.json(400, { error: '잘못된 실행 번호입니다.' });
    const run = adminRun(runId);
    return run ? routes.json(200, run) : routes.json(404, { error: '그런 실행 기록이 없습니다.' });
  }

  return null;
}

async function route(request: Request): Promise<Response> {
  const { pathname } = new URL(request.url);
  const method = request.method;

  if (method === 'OPTIONS') return routes.preflight();

  /* No invite-code check on this transport: the deployed one applies it (server/access.ts),
     and on a LAN the operator controls there is nobody to check. */
  if (pathname === '/api/health' && method === 'GET') return routes.health();
  if (pathname === '/api/ai/status' && method === 'GET') return routes.aiStatus();
  if (pathname === '/api/consult/turn' && method === 'POST') return routes.consultTurn(request);
  if (pathname === '/api/cleanup/assist' && method === 'POST') return routes.cleanupAssist(request);
  if (pathname === '/api/vision/read' && method === 'POST') return routes.visionRead(request);
  if (pathname === '/api/vision/quote' && method === 'GET') return routes.visionQuote();
  if (pathname === '/api/pantry/receipt' && method === 'POST') return routes.pantryReceipt(request);
  if (pathname === '/api/pantry/plan' && method === 'POST') return routes.pantryPlan(request);

  const admin = await adminRoute(pathname, method);
  if (admin) return admin;

  return routes.json(404, { error: '없는 경로입니다.' });
}

/** Every address a phone could use, printed at startup so nobody has to go looking for it. */
function lanAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .flatMap((entry) => (entry && entry.family === 'IPv4' && !entry.internal ? [entry.address] : []));
}

function main() {
  prepareEnvironment();
  PORT = Number(process.env.PORT || 4300);
  HOST = process.env.HOST || '0.0.0.0';

  const server = createServer((incoming, response) => {
    void (async () => {
      const result = await route(await toWebRequest(incoming));
      await send(response, result);
    })().catch((error: unknown) => {
      console.error('[server] unhandled', error);
      if (!response.headersSent) {
        void send(response, routes.json(500, { error: '요청을 처리하지 못했습니다.' }));
      }
    });
  });

  server.listen(PORT, HOST, () => {
    void (async () => {
      const status = await getAiStatus();
      const money = (value: number | null, digits: number) =>
        value === null ? '확인 불가' : '$' + value.toFixed(digits);
      console.log('지갑 닫을 시간 — 모바일 코칭 서버');
      console.log('  listening      http://' + HOST + ':' + PORT);
      for (const address of lanAddresses()) console.log('  phone can use  http://' + address + ':' + PORT);
      console.log('  model          ' + status.model);
      console.log('  budget         ' + money(status.reservedUsd, 4) + ' / ' + money(status.spendLimitUsd, 2));
      console.log('  AI ready       ' + status.ready + '  (' + status.message + ')');
      console.log('  ledger         ' + process.env.AI_BUDGET_FILE);
    })();
  });
}

main();

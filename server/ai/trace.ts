import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

/**
 * Append-only record of agent execution order and the data handed between agents.
 * This is the evidence trail for the assignment: it shows each role actually ran, what it
 * received and what it returned. Everything written here has already been sanitized upstream
 * (see src/domain/agents/sanitize.ts) — no raw merchant names or transaction rows reach this file.
 */
const traceFile = () => resolve(process.env.AI_TRACE_FILE || '.data/agent-trace.log');

export function appendTrace(entry: Record<string, unknown>) {
  try {
    const file = traceFile();
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    appendFileSync(file, `${JSON.stringify({ loggedAt: new Date().toISOString(), ...entry })}\n`, { mode: 0o600 });
  } catch {
    // Trace logging must never break the request it is observing.
  }
}

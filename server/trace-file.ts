import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { TraceEntry } from './ai/trace';

/**
 * The trace sink the local server installs.
 *
 * Lifted out of `ai/trace.ts` unchanged — same file, same JSON lines, same 0600 — so the admin
 * console keeps reading exactly what it read before. It lives here because `ai/trace.ts` is
 * imported by every agent module, and anything it imports the deployed Worker bundle would have
 * to resolve too.
 */
const traceFile = () => resolve(process.env.AI_TRACE_FILE || '.data/agent-trace.log');

export function fileTraceSink(): (entry: TraceEntry) => void {
  return (entry) => {
    const file = traceFile();
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    appendFileSync(file, `${JSON.stringify(entry)}\n`, { mode: 0o600 });
  };
}

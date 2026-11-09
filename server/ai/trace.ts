/**
 * Append-only record of agent execution order and the data handed between agents.
 * This is the evidence trail for the assignment: it shows each role actually ran, what it
 * received and what it returned. Everything written here has already been sanitized upstream
 * (see src/domain/agents/sanitize.ts) — no raw merchant names or transaction rows reach this file.
 *
 * *Where* it is appended is the caller's choice, which is new. The local server installs a file
 * sink (`server/trace-file.ts`) and gets exactly the log it always had. The deployed build
 * installs none and the calls below become no-ops: it runs on Cloudflare Workers, which has no
 * disk, and a trace is an operator's tool for the machine the operator runs. Keeping the sink
 * out of this module is also what keeps `node:fs` out of the deployed bundle's import graph —
 * every agent module reaches this file, so one filesystem import here would reach all of them.
 */

export type TraceEntry = Record<string, unknown>;
export type TraceSink = (entry: TraceEntry) => void;

let sink: TraceSink | null = null;

export function setTraceSink(next: TraceSink | null) {
  sink = next;
}

export function appendTrace(entry: TraceEntry) {
  if (!sink) return;
  try {
    sink({ loggedAt: new Date().toISOString(), ...entry });
  } catch {
    // Trace logging must never break the request it is observing.
  }
}

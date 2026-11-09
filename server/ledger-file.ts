import { closeSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { EMPTY_LEDGER, GLOBAL, type Ledger, type LedgerBackend } from './ledger';

/**
 * The file-backed ledger, for the local server.
 *
 * This is the implementation that used to live inside `ai/provider.ts`, moved out intact: the
 * lock file plus write-to-temp-then-rename is what makes two concurrent turns safe on one disk,
 * and it keeps reading the format the existing `server/.data/ai-budget.json` is already in, so
 * no spend recorded there is lost.
 *
 * It is imported by `server/index.ts` and by tests, and by nothing the deployed build can reach.
 * That is the point: `node:fs` appears in this file and in the local entrypoint, so the Worker
 * bundle's import graph never contains a module that asks for a filesystem.
 */

type StoredV1 = { version: 1; reservedUsd?: unknown };
type StoredV2 = { version: 2; committedUsd?: unknown; spentUsd?: unknown; calls?: unknown };

const sane = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

const globalFile = () => resolve(process.env.AI_BUDGET_FILE || '.data/ai-budget.json');

/**
 * Where one scope is kept.
 *
 * The global ledger stays at the path the environment already names, because that file exists
 * and has history in it. Per-tester totals are siblings of it, one file each, with the code
 * sanitised into the name rather than interpolated raw — a scope string reaches this from a
 * request header, and a header must never be able to choose a path.
 */
function fileFor(scope: string): string {
  if (scope === GLOBAL) return globalFile();
  const safe = scope.replace(/[^\w.-]/g, '_');
  return join(dirname(globalFile()), `ledger-${safe}.json`);
}

function readStored(file: string): Ledger {
  let raw: string;
  try {
    raw = readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { ...EMPTY_LEDGER };
    // A damaged ledger must block calls rather than silently bypass the spend cap.
    throw new Error('AI 예산 기록을 확인할 수 없습니다.');
  }

  let value: StoredV1 | StoredV2;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error('AI 예산 기록을 확인할 수 없습니다.');
  }

  /* v1 held a single never-refunded `reservedUsd`. Everything it recorded was spent as far as
     anyone can now tell, so it migrates to both counters rather than being discarded. */
  if (value.version === 1 && sane((value as StoredV1).reservedUsd)) {
    const spent = (value as StoredV1).reservedUsd as number;
    return { committedUsd: spent, spentUsd: spent, calls: 0 };
  }
  const v2 = value as StoredV2;
  if (v2.version === 2 && sane(v2.committedUsd) && sane(v2.spentUsd) && sane(v2.calls)) {
    return { committedUsd: v2.committedUsd, spentUsd: v2.spentUsd, calls: v2.calls };
  }
  throw new Error('AI 예산 기록을 확인할 수 없습니다.');
}

/**
 * Applies a change under an exclusive lock.
 *
 * Two requests can arrive at once and neither can read-modify-write over the other: the lock
 * file is created with `wx`, so the second one fails to take it rather than proceeding.
 */
function withLedger<T>(file: string, change: (current: Ledger) => { next: Ledger; result: T }): T {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });

  let lock: number;
  try {
    lock = openSync(`${file}.lock`, 'wx', 0o600);
  } catch {
    throw new Error('AI 예산 기록이 사용 중입니다. 잠시 후 다시 시도해 주세요.');
  }

  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    const { next, result } = change(readStored(file));
    writeFileSync(temporary, JSON.stringify({ version: 2, ...next }), { mode: 0o600, flag: 'wx' });
    renameSync(temporary, file);
    return result;
  } finally {
    try {
      unlinkSync(temporary);
    } catch {
      /* nothing was written on the failure path */
    }
    closeSync(lock);
    unlinkSync(`${file}.lock`);
  }
}

export function fileBackend(): LedgerBackend & { durable: true } {
  return {
    durable: true,

    async add(scope, delta) {
      return withLedger(fileFor(scope), (current) => {
        const next: Ledger = {
          committedUsd: Math.max(0, current.committedUsd + (delta.committedUsd ?? 0)),
          spentUsd: Math.max(0, current.spentUsd + (delta.spentUsd ?? 0)),
          calls: Math.max(0, current.calls + (delta.calls ?? 0)),
        };
        return { next, result: next.committedUsd };
      });
    },

    async read(scope) {
      return readStored(fileFor(scope));
    },
  };
}

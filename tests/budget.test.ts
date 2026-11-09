import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { __test, getAiStatus, HARD_LIMIT_USD } from '../server/ai/provider';
import { setLedgerBackend } from '../server/ledger';
import { fileBackend } from '../server/ledger-file';

/**
 * The spend ledger, which is the only thing standing between a $15-per-million-tokens model and
 * an unbounded bill.
 *
 * The module reads its path from the environment at call time, so each test points it at a fresh
 * temp file and re-imports. Nothing here touches the real ledger and nothing makes a network
 * call — `callJson` is never invoked; the reserve/settle behaviour is exercised through the
 * status it produces.
 */

let dir: string;
let ledger: string;

/**
 * The module holds no state of its own — every `process.env` lookup happens inside a function,
 * and the ledger lives behind the backend installed in `beforeEach` — so one static import can
 * serve every test as long as each one points `AI_BUDGET_FILE` at a fresh file first.
 *
 * Reserving and settling are asynchronous now, because the deployed server keeps this ledger in
 * Redis rather than in a file it could lock. The behaviour being asserted is unchanged: these
 * are the same figures the synchronous version produced.
 */
const freshProvider = async () => ({ getAiStatus, __test, HARD_LIMIT_USD });

const read = () => JSON.parse(readFileSync(ledger, 'utf8'));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'wallet-budget-'));
  ledger = join(dir, 'ai-budget.json');
  process.env.AI_BUDGET_FILE = ledger;
  process.env.AI_ENABLED = 'true';
  process.env.OPENAI_API_KEY = 'test-key-not-real';
  delete process.env.AI_SPEND_LIMIT_USD;
  /* The provider no longer owns a ledger — it uses whichever backend was installed, and the
     file-backed one is what this suite is about. Installing it per test is also what pins it to
     the fresh temp path set above. */
  setLedgerBackend(fileBackend());
});

afterEach(() => {
  delete process.env.AI_BUDGET_FILE;
  delete process.env.AI_ENABLED;
  delete process.env.OPENAI_API_KEY;
  delete process.env.AI_SPEND_LIMIT_USD;
});

describe('the ledger', () => {
  it('starts empty and reports ready', async () => {
    const { getAiStatus } = await freshProvider();
    const status = await getAiStatus();
    expect(status.reservedUsd).toBe(0);
    expect(status.spentUsd).toBe(0);
    expect(status.ready).toBe(true);
  });

  it('releases the unused part of a reservation once the real cost is known', async () => {
    const { getAiStatus, __test } = await freshProvider();

    const reserved = await __test.reserve(0.027);
    expect((await getAiStatus()).reservedUsd).toBeCloseTo(0.027, 6);

    await __test.settle(reserved, 0.0031);
    const status = await getAiStatus();
    // Only what the call actually cost stays committed.
    expect(status.reservedUsd).toBeCloseTo(0.0031, 6);
    expect(status.spentUsd).toBeCloseTo(0.0031, 6);
    expect(status.calls).toBe(1);
  });

  it('is what lets a whole consultation fit inside the cap', async () => {
    const { getAiStatus, __test } = await freshProvider();

    /* Seven turns at the gpt-5.4 worst case would reserve about $0.19 at once and a second
       consultation would be refused. Settling each turn keeps the committed total at what was
       really spent, which is roughly a tenth of that. */
    for (let turn = 0; turn < 7; turn += 1) {
      const reserved = await __test.reserve(0.027);
      await __test.settle(reserved, 0.005);
    }
    const status = await getAiStatus();
    expect(status.reservedUsd).toBeCloseTo(0.035, 6);
    expect(status.calls).toBe(7);
    expect(status.ready).toBe(true);
  });

  it('refuses a reservation that would breach the cap', async () => {
    const { __test } = await freshProvider();
    await expect(__test.reserve(HARD_LIMIT_USD + 0.01)).rejects.toThrow(/예산 한도/);
  });

  it('charges a call that was billed but whose answer we rejected', async () => {
    const { getAiStatus, __test } = await freshProvider();
    const reserved = await __test.reserve(0.027);
    // The model replied and we refused the reply: the tokens were still billed.
    await __test.settle(reserved, 0.004);
    expect((await getAiStatus()).spentUsd).toBeCloseTo(0.004, 6);
  });

  it('charges nothing for a call that never reached the model', async () => {
    const { getAiStatus, __test } = await freshProvider();
    const reserved = await __test.reserve(0.027);
    await __test.settle(reserved, 0);
    const status = await getAiStatus();
    expect(status.reservedUsd).toBe(0);
    expect(status.spentUsd).toBe(0);
    expect(status.calls).toBe(0);
  });

  /*
    The approved ceiling, pinned on its own.

    Separate from the behaviour tests below, which now read the constant instead of repeating
    the figure — those should keep passing when the owner changes the ceiling, and this one
    should fail, because changing how much of someone's money the app may spend is exactly the
    kind of edit that should not pass silently.
  */
  it('spends no more than the approved ceiling', async () => {
    // Raised 1.00 → 5.00 by the owner on 2026-11-09, after the $1 ceiling was reached twice and
    // the app degraded to its rule-based path without saying why. This line moves only with them.
    const { HARD_LIMIT_USD } = await freshProvider();
    expect(HARD_LIMIT_USD).toBe(5.0);
  });

  it('stops being ready once the cap is reached', async () => {
    const { getAiStatus, __test, HARD_LIMIT_USD } = await freshProvider();
    const reserved = await __test.reserve(HARD_LIMIT_USD - 0.01);
    await __test.settle(reserved, HARD_LIMIT_USD);
    expect((await getAiStatus()).ready).toBe(false);
  });

  it('honours a lower ceiling from the environment but never a higher one', async () => {
    process.env.AI_SPEND_LIMIT_USD = '0.05';
    const lowered = await freshProvider();
    expect((await lowered.getAiStatus()).spendLimitUsd).toBe(0.05);
    await expect(lowered.__test.reserve(0.06)).rejects.toThrow(/예산 한도/);

    /* An env var may only ever lower the ceiling. This is the guard that makes the constant
       above the single source of truth for what was approved. */
    process.env.AI_SPEND_LIMIT_USD = '99';
    const raised = await freshProvider();
    expect((await raised.getAiStatus()).spendLimitUsd).toBe(raised.HARD_LIMIT_USD);
  });

  it('migrates the v1 ledger instead of losing what was already spent', async () => {
    writeFileSync(ledger, JSON.stringify({ version: 1, reservedUsd: 0.0291 }));
    const { getAiStatus } = await freshProvider();
    const status = await getAiStatus();
    expect(status.reservedUsd).toBeCloseTo(0.0291, 6);
    expect(status.spentUsd).toBeCloseTo(0.0291, 6);
  });

  it('blocks rather than resets when the ledger is damaged', async () => {
    writeFileSync(ledger, '{ not json');
    const { getAiStatus } = await freshProvider();
    const status = await getAiStatus();
    expect(status.ready).toBe(false);
    expect(status.reservedUsd).toBeNull();
  });

  it('writes a v2 record', async () => {
    const { __test } = await freshProvider();
    await __test.settle(await __test.reserve(0.01), 0.002);
    expect(read().version).toBe(2);
  });
});

describe('status', () => {
  it('reports the model each role uses', async () => {
    const { getAiStatus } = await freshProvider();
    const status = (await getAiStatus()) as unknown as { roleModels: Record<string, string>; model: string };
    expect(status.roleModels['분석가']).toBe('gpt-5.4-mini');
    expect(status.roleModels['코치']).toBe('gpt-5.4');
    // The headline model is the one that writes the report the user reads.
    expect(status.model).toBe('gpt-5.4');
  });
});

describe('spend guards', () => {
  it('is not ready without a key', async () => {
    delete process.env.OPENAI_API_KEY;
    const { getAiStatus } = await freshProvider();
    expect((await getAiStatus()).ready).toBe(false);
  });

  it('is not ready when disabled', async () => {
    process.env.AI_ENABLED = 'false';
    const { getAiStatus } = await freshProvider();
    expect((await getAiStatus()).ready).toBe(false);
  });
});

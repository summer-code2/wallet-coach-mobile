import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ConsultHistory } from '@/domain/agents/types';
import type { Plan } from '@/domain/plan';

/**
 * What previous consultations settled, kept on this phone.
 *
 * Until now every consultation started cold. The user would say "카페는 못 끊어요", get a plan,
 * close the app — and next month be asked the same question and offered the same plan, because
 * nothing they had told the coaches survived the session. The merchant dictionary persisted;
 * their own preferences did not.
 *
 * ## What is stored, and what deliberately is not
 *
 * Only outcomes of decisions the app itself recorded: a category the user protected, a plan they
 * declined, a plan they were given and whether the next statement showed it working. **No free
 * text the user typed is kept** — `action` sentences come from the plan, which the app wrote.
 * No amounts from the statement, no merchant names, no dates, no transactions.
 *
 * ## Why a separate key from the merchant dictionary
 *
 * They answer different questions and deserve different answers from the user. The dictionary is
 * "what is this shop" and is useless to anyone else; this is "what did you promise and did you
 * keep it", which is a record of the person rather than of the data. Separate keys mean the
 * privacy screen can delete one without the other, and a user who wants the convenience of
 * remembered shop names does not have to accept a coaching history to get it.
 *
 * ## Leaving the device
 *
 * Never, unless the user ticks a second switch on 소비 분석 that exists only for this. The AI
 * consent covers this month's category totals; it does not cover a history of what this person
 * failed to do, and bundling the two would make the first consent mean more than it says.
 */

const KEY = 'wallet-coach-mobile/coach-memory/v1';

/** Enough to be useful, small enough that a prompt built from it stays short. */
const MAX_REFUSED = 10;
const MAX_OUTCOMES = 10;
const MAX_KEEP = 12;

export type CoachMemory = {
  version: 1;
  /** Categories the user has said they will not give up. */
  keep: string[];
  /** Plans they turned down, so the same one is not offered again. */
  refused: { category: string; action: string; at: string }[];
  /** Plans they accepted, and what the next statement showed. Oldest first. */
  outcomes: {
    category: string;
    action: string;
    targetMonthly: number;
    at: string;
    actualReduction?: number;
    verdict?: 'achieved' | 'improved' | 'missed';
  }[];
};

export const emptyMemory = (): CoachMemory => ({ version: 1, keep: [], refused: [], outcomes: [] });

const today = () => new Date().toISOString().slice(0, 10);

/** Every read is guarded: storage can be unavailable, and a coach with no memory still works. */
export async function loadMemory(): Promise<CoachMemory> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return emptyMemory();
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return emptyMemory();
    const value = parsed as Partial<CoachMemory>;
    if (value.version !== 1) return emptyMemory();
    return {
      version: 1,
      keep: (value.keep ?? []).filter((item) => typeof item === 'string').slice(0, MAX_KEEP),
      refused: (value.refused ?? []).filter((item) => item && typeof item.category === 'string').slice(-MAX_REFUSED),
      outcomes: (value.outcomes ?? []).filter((item) => item && typeof item.category === 'string').slice(-MAX_OUTCOMES),
    };
  } catch {
    return emptyMemory();
  }
}

async function save(memory: CoachMemory): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    // Failing to remember must never break the consultation that is happening now.
  }
}

/** Records the categories this consultation established as off-limits. */
export async function rememberKeep(categories: string[]): Promise<void> {
  if (!categories.length) return;
  const memory = await loadMemory();
  memory.keep = [...new Set([...memory.keep, ...categories])].slice(-MAX_KEEP);
  await save(memory);
}

/**
 * Records a plan the reviewer approved and the coach finalised.
 *
 * The plan's own `savings.monthly` is stored as the target so the outcome can be judged against
 * what was actually promised rather than against a figure recomputed later from different data.
 */
export async function rememberPlan(plan: Plan): Promise<void> {
  const memory = await loadMemory();
  memory.outcomes = [
    ...memory.outcomes.filter((item) => !(item.category === plan.category && item.action === plan.action)),
    { category: plan.category, action: plan.action, targetMonthly: plan.savings.monthly, at: today() },
  ].slice(-MAX_OUTCOMES);
  await save(memory);
}

/** Records that the user asked for something else instead of this plan. */
export async function rememberRefusal(plan: { category: string; action: string }): Promise<void> {
  const memory = await loadMemory();
  memory.refused = [
    ...memory.refused.filter((item) => !(item.category === plan.category && item.action === plan.action)),
    { category: plan.category, action: plan.action, at: today() },
  ].slice(-MAX_REFUSED);
  await save(memory);
}

/**
 * Attaches what the next month's statement actually showed to the most recent plan for that
 * category — the only place in this app where a promise meets a measurement.
 */
export async function rememberOutcome(
  category: string,
  actualReduction: number,
  verdict: 'achieved' | 'improved' | 'missed',
): Promise<void> {
  const memory = await loadMemory();
  for (let index = memory.outcomes.length - 1; index >= 0; index -= 1) {
    if (memory.outcomes[index].category === category) {
      memory.outcomes[index] = { ...memory.outcomes[index], actualReduction, verdict };
      await save(memory);
      return;
    }
  }
}

export async function clearMemory(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    /* nothing to do */
  }
}

/** Counts for the privacy screen, so "지우기"는 무엇을 지우는지 알고 누를 수 있습니다. */
export async function memorySize(): Promise<{ keep: number; refused: number; outcomes: number; total: number }> {
  const memory = await loadMemory();
  const total = memory.keep.length + memory.refused.length + memory.outcomes.length;
  return { keep: memory.keep.length, refused: memory.refused.length, outcomes: memory.outcomes.length, total };
}

/**
 * The shape the agents see — stripped of the dates, which are nobody's business on the wire and
 * tell the model nothing it can use.
 */
export const toHistory = (memory: CoachMemory): ConsultHistory => ({
  keep: memory.keep,
  refused: memory.refused.map(({ category, action }) => ({ category, action })),
  outcomes: memory.outcomes.map(({ category, action, targetMonthly, actualReduction, verdict }) => ({
    category,
    action,
    targetMonthly,
    ...(actualReduction !== undefined ? { actualReduction } : {}),
    ...(verdict ? { verdict } : {}),
  })),
});

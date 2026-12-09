import { priced, type Cadence, type Proposal } from '../plan';
import { TIME_BAND_LABEL, type TimeBand } from '../transactions';
import { isHouseholdSize } from '../household';
import type { BandCount, CategoryPattern } from '../patterns';
import { LIMITS } from './limits';
import { ROLES, type ConsultHistory, type ConsultState, type Entry, type Facts, type Role } from './types';

/**
 * The consultation is stateless on the server: the client posts the whole blackboard back each
 * turn. That means everything arriving here is untrusted input, including the parts an earlier
 * response produced — a caller can edit them. Nothing is taken on faith:
 *
 *  - money is recomputed from the proposal fields rather than read from the request,
 *  - the reviewer's verdict is recomputed in code (see `verdict`),
 *  - protected categories are re-derived from the user's own words (see `inferKeep`),
 *  - free text is length-capped and stripped of e-mail and phone patterns before it can be
 *    echoed into a prompt.
 */

export class InputError extends Error {}
export const invalid = (detail: string) => new InputError(`상담 데이터 형식이 올바르지 않습니다: ${detail}`);

export function asObject(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid(label);
  return value as Record<string, unknown>;
}

/** Strips e-mail and phone-like patterns from free text before it leaves the machine. */
export function redact(value: string): string {
  return value
    .replace(/[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}/g, '[이메일 삭제]')
    .replace(/\+?\d[\d\s().-]{6,}\d/g, '[번호 삭제]');
}

export function text(value: unknown, label: string, max = 600): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw invalid(label);
  return redact(value.trim());
}

export function numberIn(value: unknown, label: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw invalid(label);
  return value;
}

const bounded = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : fallback;

export function sanitizeFacts(raw: unknown): Facts {
  const input = asObject(raw, 'facts');

  const rollups = (value: unknown, label: string) => {
    if (!Array.isArray(value) || value.length > 60) throw invalid(label);
    return value.map((item) => {
      const row = asObject(item, label);
      return {
        category: text(row.category, `${label}.category`, 80),
        total: numberIn(row.total, `${label}.total`, -1e12, 1e12),
        count: numberIn(row.count, `${label}.count`, 1, 1e7),
      };
    });
  };

  const categories = rollups(input.categories, 'categories');
  if (!categories.length) throw invalid('categories가 비어 있습니다');

  const known = new Set(categories.map((item) => item.category));
  if (!Array.isArray(input.keep) || input.keep.length > 60) throw invalid('keep');
  // A protected category that is not in this user's data cannot protect anything, and would
  // only widen what gets echoed into the prompt.
  const keep = [...new Set(input.keep.map((item) => text(item, 'keep', 80)))].filter((item) => known.has(item));

  const whole = (value: unknown, max: number) =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max ? Math.round(value) : 0;

  const bands = (value: unknown): BandCount[] | null => {
    if (!Array.isArray(value)) return null;
    const rows = value.flatMap((item) => {
      const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
      if (!row || !(typeof row.band === 'string' && row.band in TIME_BAND_LABEL)) return [];
      const band = row.band as TimeBand;
      return [{ band, label: TIME_BAND_LABEL[band], count: whole(row.count, 1e6), total: whole(row.total, 1e12) }];
    });
    return rows.length ? rows : null;
  };

  const patterns: CategoryPattern[] = Array.isArray(input.patterns)
    ? input.patterns.slice(0, 20).flatMap((item) => {
        const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
        if (!row || typeof row.category !== 'string') return [];
        // A pattern for a category this user does not have could only mislead the agents.
        if (!known.has(row.category)) return [];
        const list = bands(row.bands);
        return [
          {
            category: row.category,
            count: whole(row.count, 1e7),
            total: whole(row.total, 1e12),
            activeDays: whole(row.activeDays, 3650),
            repeatDays: whole(row.repeatDays, 3650),
            mostInOneDay: whole(row.mostInOneDay, 100),
            weekdayCount: whole(row.weekdayCount, 1e7),
            weekendCount: whole(row.weekendCount, 1e7),
            bands: list,
            peakBand: list?.[0] ?? null,
          },
        ];
      })
    : [];

  /*
    The fields added for richer coaching. All of them are aggregates the client computed from
    rows it already holds, and all of them are optional: a client that omits one simply gives the
    agents less to work with, which must never be an error. Every one is capped and shape-checked
    here for the same reason as the rest — the caller is the user's phone, not a trusted peer.
  */
  const monthly = Array.isArray(input.monthly)
    ? input.monthly.slice(0, 36).flatMap((item) => {
        const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
        if (!row || typeof row.month !== 'string' || !/^\d{4}-\d{2}$/.test(row.month)) return [];
        return [{ month: row.month, total: whole(row.total, 1e12), count: whole(row.count, 1e7) }];
      })
    : [];

  const weekdays = Array.isArray(input.weekdays)
    ? input.weekdays.slice(0, 7).flatMap((item) => {
        const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
        if (!row || typeof row.day !== 'number' || row.day < 0 || row.day > 6) return [];
        if (typeof row.label !== 'string' || row.label.length > 4) return [];
        return [{ day: row.day, label: row.label, count: whole(row.count, 1e7), total: whole(row.total, 1e12) }];
      })
    : [];

  const unitSpread = Array.isArray(input.unitSpread)
    ? input.unitSpread.slice(0, 20).flatMap((item) => {
        const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
        if (!row || typeof row.category !== 'string' || !known.has(row.category)) return [];
        return [{ category: row.category, median: whole(row.median, 1e12), p90: whole(row.p90, 1e12) }];
      })
    : [];

  const caveats = Array.isArray(input.caveats)
    ? input.caveats
        .filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
        .slice(0, 10)
        .map((item) => redact(item.trim()).slice(0, 120))
    : [];

  const appliedRules: NonNullable<Facts['appliedRules']> = Array.isArray(input.appliedRules)
    ? input.appliedRules.slice(0, 10).flatMap((item): NonNullable<Facts['appliedRules']> => {
        const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
        if (!row) return [];
        const action = row.action;
        if (action !== '업무·출장비' && action !== '정산받음') return [];
        if (typeof row.condition !== 'string' || !row.condition.trim()) return [];
        return [{ action, condition: redact(row.condition.trim()).slice(0, 120) }];
      })
    : [];

  return {
    periodDays: bounded(input.periodDays, 1, 3650, 30),
    fileCount: bounded(input.fileCount, 1, 50, 1),
    categories,
    ...(monthly.length ? { monthly } : {}),
    ...(weekdays.length ? { weekdays } : {}),
    ...(unitSpread.length ? { unitSpread } : {}),
    ...(caveats.length ? { caveats } : {}),
    ...(appliedRules.length ? { appliedRules } : {}),
    ...(sanitizeHistory(input.history, known) ?? {}),
    repeated: rollups(input.repeated, 'repeated').map(({ category, count, total }) => ({ category, count, total })),
    patterns,
    keep,
    monthlyIncome:
      typeof input.monthlyIncome === 'number' && Number.isFinite(input.monthlyIncome) && input.monthlyIncome > 0
        ? Math.round(input.monthlyIncome)
        : undefined,
    ...(isHouseholdSize(input.householdSize) ? { householdSize: input.householdSize } : {}),
    consent: input.consent === true,
  };
}

/**
 * The carried-over history, checked as hard as anything else that arrives from the client.
 *
 * It is the most sensitive block in the request — it describes what this person promised and
 * whether they kept it — so it is capped tightly, stripped of anything that is not one of the
 * shapes the prompt renders, and only ever reaches the model when the user ticked the second
 * switch. Categories that are not in this statement are dropped: they could only confuse.
 */
function sanitizeHistory(raw: unknown, known: Set<string>): { history: ConsultHistory } | null {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!input) return null;

  const keep = Array.isArray(input.keep)
    ? [...new Set(input.keep.filter((item): item is string => typeof item === 'string'))]
        .filter((item) => known.has(item))
        .slice(0, 12)
    : [];

  const refused = Array.isArray(input.refused)
    ? input.refused.slice(0, 10).flatMap((item) => {
        const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
        if (!row || typeof row.category !== 'string' || typeof row.action !== 'string') return [];
        if (!row.action.trim()) return [];
        return [{ category: row.category, action: redact(row.action.trim()).slice(0, 200) }];
      })
    : [];

  const outcomes: ConsultHistory['outcomes'] = Array.isArray(input.outcomes)
    ? input.outcomes.slice(-10).flatMap((item): ConsultHistory['outcomes'] => {
        const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
        if (!row || typeof row.category !== 'string' || typeof row.action !== 'string') return [];
        const verdict =
          row.verdict === 'achieved' || row.verdict === 'improved' || row.verdict === 'missed' ? row.verdict : undefined;
        return [
          {
            category: row.category,
            action: redact(row.action.trim()).slice(0, 200),
            targetMonthly: typeof row.targetMonthly === 'number' && Number.isFinite(row.targetMonthly)
              ? Math.max(0, Math.round(row.targetMonthly))
              : 0,
            ...(typeof row.actualReduction === 'number' && Number.isFinite(row.actualReduction)
              ? { actualReduction: Math.round(row.actualReduction) }
              : {}),
            ...(verdict ? { verdict } : {}),
          },
        ];
      })
    : [];

  if (!keep.length && !refused.length && !outcomes.length) return null;
  return { history: { keep, refused, outcomes } };
}

function sanitizeProposal(raw: unknown, label: string): Proposal {
  const row = asObject(raw, label);
  return {
    category: text(row.category, `${label}.category`, 80),
    action: text(row.action, `${label}.action`, 300),
    cadence: (row.cadence === 'month' ? 'month' : 'week') as Cadence,
    frequency: numberIn(row.frequency, `${label}.frequency`, 1, 60),
    unitAmount: numberIn(row.unitAmount, `${label}.unitAmount`, 0, 1e9),
    replacementCost: numberIn(row.replacementCost, `${label}.replacementCost`, 0, 1e9),
  };
}

export function sanitizeEntries(raw: unknown): Entry[] {
  if (raw === undefined) return [];
  // The cap counts user turns too, so a caller cannot pad the blackboard to bloat the prompt.
  if (!Array.isArray(raw) || raw.length > LIMITS.maxAgentTurns * 3) throw invalid('entries');

  return raw.map((item, index) => {
    const row = asObject(item, `entries[${index}]`);
    const speaker = row.speaker;
    if (speaker !== 'user' && !ROLES.includes(speaker as Role)) throw invalid(`entries[${index}].speaker`);

    const entry: Entry = {
      speaker: speaker as Role | 'user',
      message: text(row.message, `entries[${index}].message`, 1200),
    };

    if (row.question !== undefined) {
      const question = asObject(row.question, `entries[${index}].question`);
      entry.question = {
        text: text(question.text, `entries[${index}].question.text`, 300),
        ...(Array.isArray(question.options)
          ? {
              options: question.options
                .filter((option): option is string => typeof option === 'string' && Boolean(option.trim()))
                .map((option) => redact(option.trim()).slice(0, 60))
                .slice(0, 6),
            }
          : {}),
      };
    }

    if (row.review !== undefined) {
      const review = asObject(row.review, `entries[${index}].review`);
      entry.review = {
        approved: review.approved === true,
        ...(typeof review.ground === 'string' && review.ground.trim()
          ? { ground: redact(review.ground.trim()).slice(0, 300) }
          : {}),
        /*
          Kept, because two limits are counted off it and both were silently dead without it.
          The server holds no session, so a review only reaches the next turn through this
          function — and dropping `concern` here made `judgementRejections` count 0 every time.
          `maxJudgementRejections` is 1; a live run produced four judgement rejections in a row,
          each one a reworded "주 3회 쓰시는데 줄이기 어려워 보입니다", which is exactly the loop
          that limit exists to stop. It also left the coach never told about a reservation that
          came with an approval.
        */
        ...(typeof review.concern === 'string' && review.concern.trim()
          ? { concern: redact(review.concern.trim()).slice(0, 200) }
          : {}),
        checks: Array.isArray(review.checks)
          ? review.checks.slice(0, 8).flatMap((item) => {
              const check = item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
              if (!check || typeof check.label !== 'string' || typeof check.detail !== 'string') return [];
              return [
                {
                  label: redact(check.label.trim()).slice(0, 60),
                  passed: check.passed === true,
                  detail: redact(check.detail.trim()).slice(0, 300),
                },
              ];
            })
          : [],
      };
    }

    // Recomputed from the proposal fields, so an edited savings figure in the request is ignored.
    if (row.plan !== undefined) entry.plan = priced(sanitizeProposal(row.plan, `entries[${index}].plan`));

    if (typeof row.fallbackReason === 'string' && row.fallbackReason.trim()) {
      entry.fallbackReason = redact(row.fallbackReason.trim()).slice(0, 300);
    }
    if (typeof row.note === 'string' && row.note.trim()) {
      entry.note = redact(row.note.trim()).slice(0, 300);
    }

    return entry;
  });
}

/* ------------------------------------------------------------------ */
/* Re-deriving what the user asked to protect                          */
/* ------------------------------------------------------------------ */

/** Words that turn a mention of a category into "cut this". */
const CUT_HINT = /줄|끊|포기|빼|안\s*써|아껴/;
/** Words that turn it into "keep this". */
const KEEP_HINT = /못\s*끊|포기\s*못|지키|유지|계속|놓칠\s*수|없으면\s*안|낙|필수|사수/;
/**
 * Words that give explicit permission to cut.
 *
 * Needed because a sentence can contain both: "배달은 줄여도 괜찮아요" carries no keep word, but
 * "카페가 유일한 낙이지만 줄여도 괜찮아요" carries both and means the second half.
 */
const ALLOW_HINT = /괜찮|상관없|줄여도\s*(되|돼|좋)|줄일게|줄여볼|끊어도|안\s*써도|포기할\s*수\s*있/;

/** Splits a sentence into clauses, so one mention is not judged by another clause's verb. */
export const clausesOf = (message: string) =>
  message.split(/[,.·\n]|그리고|하지만|대신|근데|는데\s*|지만\s*|고\s+/);

/**
 * Does this text ask to protect `category`?
 *
 * Shared by `inferKeep` (which reads the user's turns) and by the reviewer's verdict (which has
 * to decide whether a quote really expresses refusal). Both must agree, or the reviewer can
 * reject a plan on a quote that actually permitted it — observed live, and the reason this is
 * one function rather than two.
 */
export function readsAsKeep(message: string, category: string): boolean {
  for (const clause of clausesOf(message)) {
    if (!clause.includes(category)) continue;
    if (!KEEP_HINT.test(clause)) continue;
    if (ALLOW_HINT.test(clause)) continue;
    // "못 끊어요" contains 끊, which is also a cut hint; the more specific phrasing wins.
    if (/못\s*끊|포기\s*못/.test(clause) || !CUT_HINT.test(clause.replace(KEEP_HINT, ''))) return true;
  }
  return false;
}

/** A refusal that names no category at all, e.g. "그건 못 줄여요". */
export const readsAsRefusal = (message: string) => KEEP_HINT.test(message) && !ALLOW_HINT.test(message);

/**
 * Works out which categories the user asked to protect, from their own words.
 *
 * The client tracks this too, but the server must not depend on it: a caller that omits `keep`
 * would otherwise lose the protection entirely. Observed live in V2 — the strategist proposed
 * cutting 카페 immediately after the user said "카페는 못 끊어요".
 */
export function inferKeep(entries: Entry[], categories: string[]): string[] {
  const keep = new Set<string>();

  for (const entry of entries) {
    if (entry.speaker !== 'user') continue;
    for (const category of categories) {
      if (readsAsKeep(entry.message, category)) keep.add(category);
    }
  }

  return [...keep];
}

/* ------------------------------------------------------------------ */
/* Reading which topic the user wants worked on                        */
/* ------------------------------------------------------------------ */

/**
 * "Not that one." The user is declining or correcting a topic rather than choosing it.
 *
 * This whole section exists because the only thing that used to count as a choice was a message
 * that *was* a category name — a tapped chip. A typed question or a correction was invisible, so
 * the first chip became permanent. Observed live: the user tapped 카페, the consultation
 * finished, they asked "편의점은 어떻게 줄일까요?", and every later turn still came back about
 * 카페 — including after they said plainly that 카페 was the wrong category.
 */
const DROP_HINT = /아니|아냐|아녜|말고|말구|빼고|대신|제외|싫|그만|관심\s*없|필요\s*없/;

/**
 * "Work on this one." The user is naming what they want tackled.
 *
 * Deliberately a hint list rather than a parser: the only distinction that has to hold is
 * "편의점은 어떻게 줄일까요?" (a choice of topic) against "편의점이 가까워서요" (an answer to
 * *why*, which must not silently re-aim the consultation).
 */
const PICK_HINT = /줄|끊|아끼|아껴|절약|어떻게|어떡|어쩌|방법|할까|해야|하고\s*싶|듣고\s*싶|알려|추천|제안|부터|쪽|궁금/;

/**
 * A typed answer that is the category name and nothing but particles — "편의점이요", "카페로요".
 *
 * The same thing a tapped chip is, typed out, so it counts as the same choice. Checked by what
 * is *left over* rather than by length, because "카페를 자주 가요" is also short and is a
 * description of a habit, not a decision to work on it.
 */
const isBareMention = (said: string, category: string) =>
  /^[은는이가을를로으와과도만요예네넹임\s.!?·~]*$/.test(said.replace(category, ''));

/** What one user turn says about the consultation topic. */
export type TopicRead = { chosen?: string; refused: string[] };

/**
 * Reads one user message for a topic choice, a topic refusal, or neither.
 *
 * Each mention is judged by the text that follows it up to the next mention, so one clause's
 * verb cannot speak for another category — "카페 말고 편의점이요" refuses the first and chooses
 * the second. A correction that names only the wrong category ("카페가 아니에요") refuses
 * without choosing, which is what lets an earlier request stand instead of being overwritten.
 */
export function readTopic(message: string, choosable: string[]): TopicRead {
  const said = message.trim();
  // A tapped chip is exactly a category name and nothing else. It needs no interpretation.
  if (choosable.includes(said)) return { chosen: said, refused: [] };

  const mentions = choosable
    .map((category) => ({ category, at: said.indexOf(category) }))
    .filter((item) => item.at >= 0)
    .sort((left, right) => left.at - right.at);
  if (!mentions.length) return { refused: [] };

  const refused: string[] = [];
  let chosen: string | undefined;
  let afterRefusal = false;

  mentions.forEach((mention, index) => {
    const next = mentions[index + 1];
    const window = said.slice(mention.at, next ? next.at : undefined);

    // A refusal outranks a pick word in the same window: "카페는 줄이기 싫어요" carries both,
    // and `readsAsKeep` covers the protective phrasings 지킬소비 is derived from.
    if (DROP_HINT.test(window) || readsAsKeep(said, mention.category)) {
      refused.push(mention.category);
      afterRefusal = true;
      return;
    }

    // The category right after a correction is the answer, whether or not it repeats the verb:
    // the second half of "카페 말고 편의점이요" states no intent of its own and still means 편의점.
    if (afterRefusal || PICK_HINT.test(window) || (mentions.length === 1 && isBareMention(said, mention.category))) {
      chosen = mention.category;
    }
    afterRefusal = false;
  });

  return { ...(chosen ? { chosen } : {}), refused };
}

/**
 * Which category the user wants worked on, read from everything they have said.
 *
 * Scanned newest first, so the latest intent wins and changing topic mid-consultation works. A
 * refusal in a newer turn blocks that category in every older turn, which is what makes
 * "카페가 아니에요" fall back to the 편의점 the user had already asked about rather than
 * re-pinning the consultation to the chip they tapped first.
 *
 * Returning `undefined` is a valid outcome, not a failure: with no choice on record the
 * strategist picks from everything the data supports, which beats being stuck on a topic the
 * user has moved off.
 */
export function inferTarget(entries: Entry[], categories: string[], keep: string[]): string | undefined {
  const choosable = categories.filter((category) => !keep.includes(category) && category !== '미분류');
  const refused = new Set<string>();

  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index];
    if (entry.speaker !== 'user') continue;

    const read = readTopic(entry.message, choosable);
    if (read.chosen && !refused.has(read.chosen)) return read.chosen;
    read.refused.forEach((category) => refused.add(category));
  }

  return undefined;
}

export function sanitizeConsultRequest(raw: unknown): ConsultState {
  const input = asObject(raw, 'request');
  const facts = sanitizeFacts(input.facts);
  const entries = sanitizeEntries(input.entries);

  const names = facts.categories.map((item) => item.category);
  /* Three sources, all re-derived here rather than trusted: what the client sent, what the user
     said in this conversation, and what they protected in an earlier one. A category only has to
     be claimed once to stay protected. */
  const keep = [...new Set([...facts.keep, ...inferKeep(entries, names), ...(facts.history?.keep ?? [])])];
  // Derived here, never taken from the caller: the client could omit or forge it.
  const target = inferTarget(entries, names, keep);

  return { facts: { ...facts, keep, ...(target ? { target } : {}) }, entries };
}

import type { Entry, Facts } from './types';

/**
 * Words put in the user's mouth.
 *
 * Observed live on 2026-12-09: the user's only answers were "출근길에" and "배달", and the coach's
 * report said "출근길 카페는 그대로 두고 싶다고 하셨으니". Every number in it was right, so every
 * existing check passed — but a report that quotes a person saying something they did not is
 * worse than a wrong figure, because they know it is false the moment they read it.
 *
 * Deliberately narrow. It looks for one claim, "you said you want to keep X", and only where X is
 * neither protected nor mentioned by the user at all.
 */
const KEEP_CLAIM = '[^.!?]{0,24}(?:그대로|지키|포기|유지|못\\s*끊|못\\s*줄|남겨)[^.!?]{0,16}(?:하셨|말씀|셨으니|셨죠|원하시)';

const claims = (sentence: string, facts: Facts, entries: Entry[]): string | null => {
  for (const { category } of facts.categories) {
    if (facts.keep.includes(category)) continue;
    if (entries.some((entry) => entry.speaker === 'user' && entry.message.includes(category))) continue;
    const name = category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(name + KEEP_CLAIM).test(sentence)) return category;
  }
  return null;
};

const sentences = (text: string) => text.split(/(?<=[.!?])\s+/);

/** The category the text falsely says the user asked to keep, or null. */
export const inventedKeep = (text: string, facts: Facts, entries: Entry[]): string | null =>
  sentences(text).map((sentence) => claims(sentence, facts, entries)).find(Boolean) ?? null;

export const withoutInventedKeep = (text: string, facts: Facts, entries: Entry[]): string =>
  sentences(text)
    .filter((sentence) => !claims(sentence, facts, entries))
    .join(' ')
    .trim();

import AsyncStorage from '@react-native-async-storage/async-storage';
import { CATEGORIES } from '@/domain/categorize';

/**
 * What this phone has learned about merchant names.
 *
 * The built-in keyword list cannot know that 통계청구내매점 is the canteen café where this user
 * works — nobody can, except them. Once told, it should never ask again, including next month
 * when they upload a fresh statement with the same merchant on it.
 *
 * This is the **only** thing the app writes to disk. It is merchant names and category labels:
 * no amounts, no dates, no card numbers, no transaction rows. That boundary is why it can live in
 * ordinary app storage rather than the keychain — and why the privacy screen can offer to erase
 * it in one tap and have erased everything there is.
 *
 * Every call is wrapped: storage is unavailable in some states and a failed read must leave the
 * screen working, with this session's labels still applied in memory.
 */
const KEY = 'wallet-coach-mobile/merchant-dictionary/v1';
const MAX_ENTRIES = 500;

export type Dictionary = Record<string, string>;

const valid = (category: unknown): category is string =>
  typeof category === 'string' && (CATEGORIES as readonly string[]).includes(category);

export async function loadDictionary(): Promise<Dictionary> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    // A category that no longer exists would silently mislabel spending.
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>)
        .filter(([merchant, category]) => merchant.length > 0 && merchant.length <= 120 && valid(category))
        .slice(0, MAX_ENTRIES) as [string, string][],
    );
  } catch {
    return {};
  }
}

export async function saveDictionary(dictionary: Dictionary): Promise<void> {
  try {
    const trimmed = Object.entries(dictionary)
      .filter(([merchant, category]) => merchant && valid(category))
      .slice(-MAX_ENTRIES);
    await AsyncStorage.setItem(KEY, JSON.stringify(Object.fromEntries(trimmed)));
  } catch {
    // Storage being unavailable must never break the screen; labels still apply this session.
  }
}

/** Merges newly taught labels into what is already stored. */
export async function remember(labels: Dictionary): Promise<Dictionary> {
  const merged = { ...(await loadDictionary()), ...labels };
  await saveDictionary(merged);
  return merged;
}

export async function clearDictionary(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    /* nothing to do */
  }
}

/** How many merchants this phone has been taught, for the privacy screen to report honestly. */
export async function dictionarySize(): Promise<number> {
  return Object.keys(await loadDictionary()).length;
}

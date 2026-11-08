import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Take-home pay, remembered between launches.
 *
 * One number, and the only part of the profile worth keeping: it does not change month to month,
 * and re-typing it every time the app opens is the kind of friction that makes a coaching app
 * get deleted. Everything else in the profile is derived from the statement that was just read,
 * so it has nothing to remember.
 *
 * Stored on its own key, next to the merchant dictionary and the coaching memory, and erased by
 * the same screen that erases those. It is a salary figure, not a transaction: it is never
 * written to a file, and it leaves the phone only as part of the coaching facts, and only when
 * the user has turned on external AI transmission.
 */
const KEY = 'wallet-coach-mobile/income/v1';

export async function loadIncome(): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export async function saveIncome(value: number | null): Promise<void> {
  try {
    if (value && value > 0) await AsyncStorage.setItem(KEY, String(Math.round(value)));
    else await AsyncStorage.removeItem(KEY);
  } catch {
    /* Forgetting a salary figure costs one re-entry, not the session. */
  }
}

export const clearIncome = () => saveIncome(null);

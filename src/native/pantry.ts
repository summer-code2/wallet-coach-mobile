import AsyncStorage from '@react-native-async-storage/async-storage';
import { EMPTY_PANTRY, type PantryState } from '@/domain/pantry';

/**
 * The fridge inventory, remembered between launches.
 *
 * Its own key, erased by nothing else: groceries are not coaching history, and clearing one
 * should not silently empty the other. Nothing here is sent anywhere.
 */
const KEY = 'wallet-coach-mobile/pantry/v1';

export async function loadPantry(): Promise<PantryState> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return EMPTY_PANTRY;
    const parsed = JSON.parse(raw) as Partial<PantryState>;
    return {
      items: Array.isArray(parsed.items) ? parsed.items : [],
      shopping: Array.isArray(parsed.shopping) ? parsed.shopping : [],
      cooked: Array.isArray(parsed.cooked) ? parsed.cooked : [],
    };
  } catch {
    return EMPTY_PANTRY;
  }
}

export async function savePantry(state: PantryState): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* Failing to save costs the last edit after a relaunch, not the session. */
  }
}

import AsyncStorage from '@react-native-async-storage/async-storage';
import { isHouseholdSize, type HouseholdSize } from '@/domain/household';

/**
 * How many people live together, remembered between launches. Like take-home pay it describes the
 * person rather than a statement, and it leaves the phone only with a consented consultation.
 */
const KEY = 'wallet-coach-mobile/household/v1';

export async function loadHousehold(): Promise<HouseholdSize | null> {
  try {
    const value = Number(await AsyncStorage.getItem(KEY));
    return isHouseholdSize(value) ? value : null;
  } catch {
    return null;
  }
}

export async function saveHousehold(value: HouseholdSize | null): Promise<void> {
  try {
    if (value) await AsyncStorage.setItem(KEY, String(value));
    else await AsyncStorage.removeItem(KEY);
  } catch {
    /* Costs one tap after relaunch. */
  }
}

import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Whether the app's own example statement was the thing loaded last.
 *
 * A real statement is never persisted — that is a promise the privacy screen makes. The example
 * is different: its rows are invented and ship inside the app, so remembering "the example was
 * open" stores no spending at all, only one flag. Without it a reload emptied the 코치 tab, the
 * challenges and the fridge's 식비 card, which looks exactly like the features having been
 * removed.
 */
const KEY = 'wallet-coach-mobile/example/v1';

export async function loadExampleFlag(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEY)) === 'yes';
  } catch {
    return false;
  }
}

export async function saveExampleFlag(on: boolean): Promise<void> {
  try {
    if (on) await AsyncStorage.setItem(KEY, 'yes');
    else await AsyncStorage.removeItem(KEY);
  } catch {
    /* Losing the flag costs one tap on 예시 내역으로 둘러보기. */
  }
}

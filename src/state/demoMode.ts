import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * A copy of the app that forgets everything, every time it is opened.
 *
 * Demonstrating this app is awkward in a way most apps are not: it is built to remember. The
 * whole point of the product is that a promise made this month is checked against next month's
 * statement, so the second time you open it you are greeted by 이번 목표 and a history — correct
 * behaviour, and the wrong first impression to put in front of a room. Clearing it by hand
 * between runs is not something anyone should be doing with a presenter clicker in one hand.
 *
 * So `?demo=1` makes a tab that resets itself. Everything the app has stored about this person
 * is cleared before any provider reads it, which is why this runs as a module side effect and
 * not inside a component: `FirstRunProvider` asks whether the user has been onboarded during
 * its first render, and an answer that arrives afterwards is too late.
 *
 * The flag lives in `sessionStorage`, so a reload keeps demoing and closing the tab ends it.
 * That is deliberately the shortest-lived place it could live — a demo mode that survived into
 * an ordinary session would quietly delete somebody's real history.
 */

const FLAG = 'wallet-coach.demo-mode';

/** Everything this app owns. The invite code lives under another prefix and is not ours to drop. */
const OWNED_PREFIX = 'wallet-coach-mobile/';

function readFlag(): boolean {
  if (typeof window === 'undefined') return false;

  try {
    const fromUrl = new URLSearchParams(window.location?.search ?? '').get('demo');
    if (fromUrl === '1') {
      window.sessionStorage?.setItem(FLAG, '1');
      return true;
    }
    if (fromUrl === '0') {
      window.sessionStorage?.removeItem(FLAG);
      return false;
    }
    return window.sessionStorage?.getItem(FLAG) === '1';
  } catch {
    /* Private windows throw on storage access rather than returning null. A demo that cannot
       remember it is a demo is just the ordinary app, which is the safe way to fail. */
    return false;
  }
}

/**
 * Wipes synchronously on the web, which is the only place that matters here.
 *
 * A presentation runs in a browser, and there `AsyncStorage` is `localStorage` underneath — so
 * the keys can be dropped before the first provider mounts rather than one tick later. The
 * async pass after it covers a native build, where there is no synchronous option and the brief
 * window costs nothing because nobody demos a phone build this way.
 */
function forgetEverything() {
  try {
    const store = typeof localStorage !== 'undefined' ? localStorage : null;
    if (store) {
      const doomed: string[] = [];
      for (let index = 0; index < store.length; index += 1) {
        const key = store.key(index);
        if (key?.startsWith(OWNED_PREFIX)) doomed.push(key);
      }
      for (const key of doomed) store.removeItem(key);
    }
  } catch {
    /* Fall through to the async pass. */
  }

  void AsyncStorage.getAllKeys()
    .then((keys) => AsyncStorage.multiRemove(keys.filter((key) => key.startsWith(OWNED_PREFIX))))
    .catch(() => undefined);
}

/** Whether this tab is a demo. Read once, at module load, before anything asks storage a question. */
export const DEMO_MODE = readFlag();

if (DEMO_MODE) forgetEverything();

/** Which of this app's keys a reset would drop. Exported for the test that pins the prefix. */
export const isOwnedKey = (key: string): boolean => key.startsWith(OWNED_PREFIX);

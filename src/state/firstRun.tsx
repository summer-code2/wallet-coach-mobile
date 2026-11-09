import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Whether this phone has seen the introduction.
 *
 * One boolean, deliberately. There is no account in this build, so "returning user" means
 * exactly one thing: they have been through the onboarding once. Everything else a returning
 * user sees — their goal, their last report — comes from data that already persists
 * (`coach-memory`), not from a session.
 *
 * Stored under its own key rather than folded into another record so that clearing the coaching
 * history on the privacy screen does not re-introduce the app to someone who has used it for
 * months.
 *
 * It lives in a context rather than in each caller's own `useState` because two screens read it
 * and one of them writes it: the root layout decides where a launch lands, and the last
 * onboarding card marks the introduction done. Given separate copies of the state, the layout
 * never learns about the write and sends the user straight back to the introduction it just
 * finished — which is precisely what happened on device.
 */

/*
  Versioned, and the version is part of the contract.

  Bumping it re-introduces the app to everyone who already has it installed, which is the only
  way to show a rewritten introduction to people who dismissed the old one. It is not free -- a
  returning user is sent through cards they did not ask for -- so it moves only when the
  introduction itself changes materially. v2: the four-card rewrite.
*/
const KEY = 'wallet-coach-mobile/onboarded/v2';

export type FirstRun = {
  /** `null` while the answer is still being read — the splash holds until it is known. */
  onboarded: boolean | null;
  /** Resolves once the answer is on disk, so a relaunch cannot race the write. */
  complete: () => Promise<void>;
  reset: () => Promise<void>;
};

const FirstRunContext = createContext<FirstRun | null>(null);

export function FirstRunProvider({ children }: { children: ReactNode }) {
  const [onboarded, setOnboarded] = useState<boolean | null>(null);

  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(KEY)
      .then((value) => {
        if (live) setOnboarded(value === 'yes');
      })
      .catch(() => {
        // Storage unavailable: show the introduction rather than a blank home screen.
        if (live) setOnboarded(false);
      });
    return () => {
      live = false;
    };
  }, []);

  const complete = useCallback(async () => {
    setOnboarded(true);
    try {
      await AsyncStorage.setItem(KEY, 'yes');
    } catch {
      /* Failing to remember costs one repeated introduction, not the session. */
    }
  }, []);

  const reset = useCallback(async () => {
    setOnboarded(false);
    try {
      await AsyncStorage.removeItem(KEY);
    } catch {
      /* Same again: the in-memory answer is what this launch goes by. */
    }
  }, []);

  const value = useMemo(() => ({ onboarded, complete, reset }), [onboarded, complete, reset]);
  return <FirstRunContext.Provider value={value}>{children}</FirstRunContext.Provider>;
}

export function useFirstRun(): FirstRun {
  const value = useContext(FirstRunContext);
  if (!value) throw new Error('useFirstRun must be used inside FirstRunProvider');
  return value;
}

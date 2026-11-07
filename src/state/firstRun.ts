import { useCallback, useEffect, useState } from 'react';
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
 */

const KEY = 'wallet-coach-mobile/onboarded/v1';

export type FirstRun = {
  /** `null` while the answer is still being read — the splash holds until it is known. */
  onboarded: boolean | null;
  complete: () => void;
  reset: () => void;
};

export function useFirstRun(): FirstRun {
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

  const complete = useCallback(() => {
    setOnboarded(true);
    void AsyncStorage.setItem(KEY, 'yes').catch(() => {
      /* Failing to remember costs one repeated introduction, not the session. */
    });
  }, []);

  const reset = useCallback(() => {
    setOnboarded(false);
    void AsyncStorage.removeItem(KEY).catch(() => {});
  }, []);

  return { onboarded, complete, reset };
}

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CoachStyle, PlanChallenge } from '@/domain/coach';
import { DEFAULT_COACH, loadCoach, saveCoach, type CoachSettings } from '@/native/coach-settings';

/** One copy of the coach's settings, shared by the 코치 tab and the 냉장고 tab's 식비 card. */
export type Coach = CoachSettings & {
  ready: boolean;
  setBudget: (budget: number) => void;
  setStyle: (style: CoachStyle) => void;
  toggleChallenge: (id: string) => void;
  /** Takes up a consultation's plan, replacing the last one; null stops it. */
  setPlan: (plan: PlanChallenge | null) => void;
  /** Back to no budget, no challenges and the default voice — from 내 데이터. */
  reset: () => void;
};

const CoachContext = createContext<Coach | null>(null);

export function CoachProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<CoachSettings>(DEFAULT_COACH);
  const [ready, setReady] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    let live = true;
    void loadCoach().then((value) => {
      if (!live) return;
      loaded.current = true;
      setSettings(value);
      setReady(true);
    });
    return () => {
      live = false;
    };
  }, []);

  /* Nothing is written before the read answers — saving the defaults would erase the budget. */
  useEffect(() => {
    if (loaded.current) void saveCoach(settings);
  }, [settings]);

  const setBudget = useCallback((budget: number) => setSettings((s) => ({ ...s, budget })), []);
  const setStyle = useCallback((style: CoachStyle) => setSettings((s) => ({ ...s, style })), []);
  const toggleChallenge = useCallback((id: string) => {
    setSettings((s) => ({ ...s, joined: s.joined.includes(id) ? s.joined.filter((x) => x !== id) : [...s.joined, id] }));
  }, []);

  const setPlan = useCallback((plan: PlanChallenge | null) => setSettings((s) => ({ ...s, plan })), []);

  const reset = useCallback(() => setSettings(DEFAULT_COACH), []);

  const value = useMemo<Coach>(
    () => ({ ...settings, ready, setBudget, setStyle, toggleChallenge, setPlan, reset }),
    [settings, ready, setBudget, setStyle, toggleChallenge, setPlan, reset],
  );
  return <CoachContext.Provider value={value}>{children}</CoachContext.Provider>;
}

export function useCoach(): Coach {
  const value = useContext(CoachContext);
  if (!value) throw new Error('useCoach must be used inside CoachProvider');
  return value;
}

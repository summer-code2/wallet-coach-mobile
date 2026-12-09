import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CoachStyle, PlanChallenge } from '@/domain/coach';

/**
 * What the 코치 tab remembers: the monthly budget, which voice the coach speaks in, and which
 * challenges were taken up. Its own key — clearing coaching history or the fridge leaves it.
 * Nothing here is sent anywhere.
 */
export type CoachSettings = {
  /** Null until the person confirms one; the screen shows a suggestion until then. */
  budget: number | null;
  style: CoachStyle;
  joined: string[];
  /** The consultation plan being followed. One at a time, like the consultation's own advice. */
  plan: PlanChallenge | null;
};

const isPlan = (value: unknown): value is PlanChallenge => {
  const plan = value as PlanChallenge | null;
  return Boolean(
    plan &&
      typeof plan.since === 'string' &&
      plan.challenge &&
      typeof plan.challenge.title === 'string' &&
      typeof plan.challenge.category === 'string' &&
      typeof plan.challenge.target === 'number',
  );
};

export const DEFAULT_COACH: CoachSettings = { budget: null, style: 'warm', joined: [], plan: null };

const KEY = 'wallet-coach-mobile/coach/v1';

export async function loadCoach(): Promise<CoachSettings> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return DEFAULT_COACH;
    const parsed = JSON.parse(raw) as Partial<CoachSettings>;
    return {
      budget: typeof parsed.budget === 'number' && parsed.budget > 0 ? parsed.budget : null,
      style: parsed.style === 'strict' ? 'strict' : 'warm',
      joined: Array.isArray(parsed.joined) ? parsed.joined.filter((id) => typeof id === 'string') : [],
      plan: isPlan(parsed.plan) ? parsed.plan : null,
    };
  } catch {
    return DEFAULT_COACH;
  }
}

export async function saveCoach(settings: CoachSettings): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* Losing a setting costs a tap after relaunch, not the session. */
  }
}

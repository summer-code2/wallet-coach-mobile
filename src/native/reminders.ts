import { Platform } from 'react-native';
import { addDays } from '@/domain/pantry-ai';
import { expiryDigest } from '@/domain/pantry-ai';
import { todayISO, type PantryItem } from '@/domain/pantry';

/**
 * 유통기한 알림 — local notifications, no server.
 *
 * Every time the inventory changes the next week's mornings are scheduled again, one
 * notification per day, each worded for *that* day: tofu with three days left reads "3일 안에"
 * today and "오늘까지" in three days, and a single fixed message scheduled now could not say
 * both. Computing them ahead is also what makes this work offline and without an account — the
 * phone already knows everything the message needs, so nothing about the fridge is sent anywhere.
 *
 * Not available on the web build, where this is a no-op. That is stated rather than hidden: the
 * caller gets `{ ok: false, reason: 'web' }`, and the screen says push needs the phone app.
 */

const PREFIX = 'pantry-expiry-';
const HOUR = 9;
const HORIZON_DAYS = 7;

export type ReminderResult =
  | { ok: true; scheduled: number }
  | { ok: false; reason: 'web' | 'denied' | 'error' };

async function api() {
  return import('expo-notifications');
}

/** Whether notifications are already allowed, without asking. */
export async function remindersAllowed(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const N = await api();
    return (await N.getPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/**
 * Replaces this app's expiry reminders with ones that match `items`.
 *
 * Asks for permission only when `askPermission` is set, which the screen does after the person
 * taps "알림 켜기" — never on launch, where a permission dialog arrives before the app has
 * shown any reason to want it.
 */
export async function syncReminders(
  items: PantryItem[],
  options: { askPermission?: boolean; now?: Date } = {},
): Promise<ReminderResult> {
  if (Platform.OS === 'web') return { ok: false, reason: 'web' };

  try {
    const N = await api();

    let granted = (await N.getPermissionsAsync()).granted;
    if (!granted && options.askPermission) granted = (await N.requestPermissionsAsync()).granted;
    if (!granted) return { ok: false, reason: 'denied' };

    N.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
    if (Platform.OS === 'android') {
      await N.setNotificationChannelAsync('expiry', {
        name: '유통기한 알림',
        importance: N.AndroidImportance.DEFAULT,
      });
    }

    for (const scheduled of await N.getAllScheduledNotificationsAsync()) {
      if (scheduled.identifier.startsWith(PREFIX)) await N.cancelScheduledNotificationAsync(scheduled.identifier);
    }

    const now = options.now ?? new Date();
    const today = todayISO(now);
    let scheduled = 0;

    for (let offset = 0; offset <= HORIZON_DAYS; offset += 1) {
      const day = addDays(today, offset);
      const [y, m, d] = day.split('-').map(Number);
      const fireAt = new Date(y, m - 1, d, HOUR, 0, 0);
      if (fireAt.getTime() <= now.getTime() + 60_000) continue;

      /* Worded for the morning it fires, not for the moment it is scheduled. */
      const digest = expiryDigest(items, day);
      if (!digest) continue;

      await N.scheduleNotificationAsync({
        identifier: `${PREFIX}${day}`,
        content: { title: digest.title, body: digest.body },
        trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: fireAt, channelId: 'expiry' },
      });
      scheduled += 1;
    }
    return { ok: true, scheduled };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

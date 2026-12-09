/**
 * 냉장고 재고 — the pure part.
 *
 * Nothing here touches storage or React, so the rules that decide what the screen says ("3일
 * 남음", "오늘까지") can be tested without a phone. Dates are `YYYY-MM-DD` strings compared as
 * calendar days, never as instants: a food does not expire at 14:03, and a time zone must not be
 * able to move a best-before date by one.
 */

export type Place = 'fridge' | 'freezer' | 'pantry';
export type Category = 'veg' | 'meat' | 'dairy' | 'sauce' | 'etc';

export const PLACES: { value: Place; label: string }[] = [
  { value: 'fridge', label: '냉장' },
  { value: 'freezer', label: '냉동' },
  { value: 'pantry', label: '실온' },
];

export const CATEGORIES: { value: Category; label: string }[] = [
  { value: 'veg', label: '채소·과일' },
  { value: 'meat', label: '육류·수산' },
  { value: 'dairy', label: '유제품·계란' },
  { value: 'sauce', label: '소스·가공' },
  { value: 'etc', label: '기타' },
];

export type PantryItem = {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  place: Place;
  category: Category;
  /** `YYYY-MM-DD`, or null when the item has no date worth tracking. */
  expires: string | null;
  /** Set when the user marks it "다 먹음" — it moves to the shopping list instead of vanishing. */
  addedAt: string;
};

/** Why something is on the list — shown as a small tag so the list explains itself. */
export type ShoppingSource = 'manual' | 'finished' | 'recipe' | 'ai';

export type ShoppingItem = {
  id: string;
  name: string;
  done: boolean;
  /** Absent on lists saved before sources existed; read as 'manual'. */
  source?: ShoppingSource;
  /** The recipe that asked for it, when source is 'recipe'. */
  note?: string;
};

/** One cooked meal. The 코치 tab's 집밥 challenge counts these. */
export type CookEntry = { date: string; name: string };

export type PantryState = { items: PantryItem[]; shopping: ShoppingItem[]; cooked: CookEntry[] };

export const EMPTY_PANTRY: PantryState = { items: [], shopping: [], cooked: [] };

/** A year of dinners is plenty; older entries are dropped so the log cannot grow without bound. */
export const MAX_COOK_LOG = 400;

/** Items expiring within this many days are "임박". */
export const SOON_DAYS = 3;

const DAY_MS = 86_400_000;

export function isISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Today's calendar date on this phone, as `YYYY-MM-DD`. */
export function todayISO(now: Date = new Date()): string {
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${m}-${d}`;
}

/** Whole calendar days from `today` to `expires`. Negative once it is past. Null with no date. */
export function daysLeft(expires: string | null, today: string): number | null {
  if (!expires || !isISODate(expires) || !isISODate(today)) return null;
  return Math.round((Date.parse(`${expires}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);
}

export type Freshness = 'expired' | 'soon' | 'ok' | 'none';

export function freshness(expires: string | null, today: string): Freshness {
  const left = daysLeft(expires, today);
  if (left === null) return 'none';
  if (left < 0) return 'expired';
  if (left <= SOON_DAYS) return 'soon';
  return 'ok';
}

export function describeLeft(expires: string | null, today: string): string {
  const left = daysLeft(expires, today);
  if (left === null) return '기한 없음';
  if (left < 0) return `${-left}일 지남`;
  if (left === 0) return '오늘까지';
  return `${left}일 남음`;
}

/** Soonest first; items without a date last; ties by name so the order is stable. */
export function sortByExpiry(items: PantryItem[], today: string): PantryItem[] {
  return [...items].sort((a, b) => {
    const da = daysLeft(a.expires, today);
    const db = daysLeft(b.expires, today);
    if (da === null && db === null) return a.name.localeCompare(b.name, 'ko');
    if (da === null) return 1;
    if (db === null) return -1;
    return da - db || a.name.localeCompare(b.name, 'ko');
  });
}

export function attention(items: PantryItem[], today: string) {
  let expired = 0;
  let soon = 0;
  for (const item of items) {
    const f = freshness(item.expires, today);
    if (f === 'expired') expired += 1;
    else if (f === 'soon') soon += 1;
  }
  return { expired, soon };
}

const norm = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

/** Adds to the shopping list unless the same name is already waiting on it. */
export function addToShopping(
  list: ShoppingItem[],
  name: string,
  id: string,
  source: ShoppingSource = 'manual',
  note?: string,
): ShoppingItem[] {
  const clean = name.trim();
  if (!clean) return list;
  if (list.some((s) => !s.done && norm(s.name) === norm(clean))) return list;
  return [...list, { id, name: clean, done: false, source, ...(note ? { note } : {}) }];
}

/**
 * One portion used: a count above one goes down by one, anything else leaves the fridge.
 * Returns the new list and whether the item ran out — the caller offers to re-buy it.
 */
export function consumeOne(items: PantryItem[], id: string): { items: PantryItem[]; ranOut: PantryItem | null } {
  const item = items.find((i) => i.id === id);
  if (!item) return { items, ranOut: null };
  if (item.quantity > 1) {
    return { items: items.map((i) => (i.id === id ? { ...i, quantity: Math.round((i.quantity - 1) * 100) / 100 } : i)), ranOut: null };
  }
  return { items: items.filter((i) => i.id !== id), ranOut: item };
}

export type FreshGroup = { key: Freshness; title: string; items: PantryItem[] };

const GROUP_TITLES: Record<Freshness, string> = {
  expired: '기한이 지났어요',
  soon: `${SOON_DAYS}일 안에 먹어요`,
  ok: '여유 있어요',
  none: '기한 없음',
};

/** The inventory split the way the screen reads it: what needs eating, then the rest. */
export function groupByFreshness(items: PantryItem[], today: string): FreshGroup[] {
  const order: Freshness[] = ['expired', 'soon', 'ok', 'none'];
  const sorted = sortByExpiry(items, today);
  return order
    .map((key) => ({ key, title: GROUP_TITLES[key], items: sorted.filter((i) => freshness(i.expires, today) === key) }))
    .filter((g) => g.items.length > 0);
}

/** The one-tap expiry choices on the add sheet, as days from today. */
export const EXPIRY_PRESETS: { label: string; days: number | null }[] = [
  { label: '오늘', days: 0 },
  { label: '3일', days: 3 },
  { label: '1주', days: 7 },
  { label: '2주', days: 14 },
  { label: '1달', days: 30 },
  { label: '기한 없음', days: null },
];

/** "11월 28일 (토)" — how a date reads on a phone, not how it is stored. */
export function formatDay(iso: string | null): string {
  if (!iso || !isISODate(iso)) return '기한 없음';
  const [y, m, d] = iso.split('-').map(Number);
  const weekday = '일월화수목금토'[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}월 ${d}일 (${weekday})`;
}

/** "D-3", "D-DAY", "D+2" — the badge on every item. */
export function dBadge(expires: string | null, today: string): string {
  const left = daysLeft(expires, today);
  if (left === null) return '—';
  if (left === 0) return 'D-DAY';
  return left > 0 ? `D-${left}` : `D+${-left}`;
}

/** Quantity text from a field: a non-negative number, or null when it is not one. */
export function parseQuantity(text: string): number | null {
  const value = Number(text.replace(/,/g, '').trim());
  return Number.isFinite(value) && value >= 0 ? value : null;
}

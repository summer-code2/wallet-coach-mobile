import {
  CATEGORIES,
  daysLeft,
  freshness,
  isISODate,
  PLACES,
  SOON_DAYS,
  type Category,
  type PantryItem,
  type Place,
  type ShoppingItem,
} from './pantry';

/**
 * 영수증 읽기와 주간 장보기 추천 — the pure half.
 *
 * Same rule as the rest of the project: the model proposes, code decides. A model is good at
 * reading "서울우유 1L" off a receipt and at suggesting a stew for tofu that is about to turn.
 * It is not trusted with a calendar. It never writes a date; it says "keeps about 7 days" and
 * `addDays` does the arithmetic. It never decides what is in the fridge; a suggestion that
 * names something the user does not own is dropped by `sanitizePlan` before it is shown.
 *
 * Nothing here touches storage, React or the network, so the server (which validates what the
 * model returned) and the phone (which shows it) share one definition of "valid".
 */

/* ------------------------------------------------------------------ */
/* Receipt                                                             */
/* ------------------------------------------------------------------ */

export type ReceiptLine = {
  name: string;
  quantity: number;
  unit: string;
  place: Place;
  category: Category;
  /** How long it typically keeps once bought, in days; null when the model could not say. */
  shelfDays: number | null;
  confidence: number;
};

const MAX_RECEIPT_LINES = 40;
const MAX_SHELF_DAYS = 365;

const PLACE_VALUES = new Set<string>(PLACES.map((p) => p.value));
const CATEGORY_VALUES = new Set<string>(CATEGORIES.map((c) => c.value));

/**
 * 장보기 영수증에 같이 찍히지만 먹는 것이 아닌 것. The prompt already says food only, but a live read
 * still put 주방세제 in the fridge, so the rule is kept here as well.
 */
const NOT_FOOD =
  /세제|섬유유연제|락스|수세미|고무장갑|휴지|물티슈|키친타[월올]|봉투|샴푸|린스|바디워시|비누|치약|칫솔|면도기|생리대|마스크|건전지|호일|지퍼백|위생백|위생장갑/;

const clean = (value: unknown, max: number) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

/**
 * Turns whatever the model returned into lines the app can show.
 *
 * Lenient about the odd field, strict about the ones that would corrupt the inventory: a line
 * with no name is dropped, an unknown place or category falls back to the neutral value rather
 * than discarding a real purchase, and a nonsensical quantity becomes 1 (the user edits it on
 * the review screen, which every line passes through).
 */
export function sanitizeReceiptLines(raw: unknown): ReceiptLine[] {
  if (!Array.isArray(raw)) return [];
  const out: ReceiptLine[] = [];
  for (const entry of raw) {
    if (out.length >= MAX_RECEIPT_LINES) break;
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;

    const name = clean(row.name, 40);
    if (!name || NOT_FOOD.test(name)) continue;

    const quantity =
      typeof row.quantity === 'number' && Number.isFinite(row.quantity) && row.quantity > 0 && row.quantity <= 999
        ? Math.round(row.quantity * 100) / 100
        : 1;
    const shelf =
      typeof row.shelfDays === 'number' && Number.isFinite(row.shelfDays) && row.shelfDays >= 1
        ? Math.min(MAX_SHELF_DAYS, Math.round(row.shelfDays))
        : null;
    const confidence =
      typeof row.confidence === 'number' && row.confidence >= 0 && row.confidence <= 1 ? row.confidence : 0.5;

    out.push({
      name,
      quantity,
      unit: clean(row.unit, 6) || '개',
      place: typeof row.place === 'string' && PLACE_VALUES.has(row.place) ? (row.place as Place) : 'fridge',
      category:
        typeof row.category === 'string' && CATEGORY_VALUES.has(row.category) ? (row.category as Category) : 'etc',
      shelfDays: shelf,
      confidence,
    });
  }
  return out;
}

/** `today` plus `days` calendar days, as `YYYY-MM-DD`. UTC arithmetic on a date-only string. */
export function addDays(today: string, days: number): string {
  if (!isISODate(today)) throw new RangeError('addDays: today must be YYYY-MM-DD');
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + Math.round(days));
  return date.toISOString().slice(0, 10);
}

/** A receipt line as an inventory item, with the expiry worked out here rather than guessed. */
export function lineToItem(line: ReceiptLine, today: string): Omit<PantryItem, 'id' | 'addedAt'> {
  return {
    name: line.name,
    quantity: line.quantity,
    unit: line.unit,
    place: line.place,
    category: line.category,
    expires: line.shelfDays === null ? null : addDays(today, line.shelfDays),
  };
}

/** Below this, a line is shown unticked so a misread is something the user opts into. */
export const RECEIPT_REVIEW_BELOW = 0.6;

/* ------------------------------------------------------------------ */
/* Weekly plan                                                         */
/* ------------------------------------------------------------------ */

export type WeekPlan = {
  /** One or two sentences: what the week looks like. */
  summary: string;
  /** Things already in the fridge that should be eaten first, each with an idea. */
  useSoon: { name: string; idea: string }[];
  /** What to buy this week. */
  buy: { name: string; quantity: string; reason: string }[];
};

const MAX_USE_SOON = 5;
const MAX_BUY = 10;
/** More than this many items in the prompt adds cost without adding information. */
const MAX_PLAN_ITEMS = 60;

const norm = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * The stocked item a model's wording refers to.
 *
 * `planInput` lists "두부 1모 (냉장, 2일 남음)", and a model told to copy the name as written may
 * copy the amount too. Only an amount or a bracket may follow the name, so "두부 과자" is still
 * not "두부".
 */
function findOwned(name: string, items: PantryItem[]): PantryItem | undefined {
  const wanted = norm(name);
  const exact = items.find((item) => norm(item.name) === wanted);
  if (exact) return exact;
  return items.find((item) => {
    const own = norm(item.name);
    return wanted.startsWith(own) && /^\s*[\d(]/.test(wanted.slice(own.length));
  });
}

/**
 * What the planner is told about the kitchen.
 *
 * Names, amounts and days left — never an id, a price or anything about the person. Days left is
 * computed here so the model reads "2일 남음" instead of subtracting dates, which it does badly.
 */
export function planInput(items: PantryItem[], shopping: ShoppingItem[], today: string): string {
  const stock = [...items]
    .sort((a, b) => (daysLeft(a.expires, today) ?? 9999) - (daysLeft(b.expires, today) ?? 9999))
    .slice(0, MAX_PLAN_ITEMS)
    .map((item) => {
      const left = daysLeft(item.expires, today);
      const when = left === null ? '기한 모름' : left < 0 ? `${-left}일 지남` : left === 0 ? '오늘까지' : `${left}일 남음`;
      const place = PLACES.find((p) => p.value === item.place)?.label ?? '';
      return `- ${item.name} ${item.quantity}${item.unit} (${place}, ${when})`;
    });
  const waiting = shopping.filter((s) => !s.done).map((s) => `- ${s.name}`);

  return [
    `오늘: ${today}`,
    '현재 냉장고 재고:',
    stock.length ? stock.join('\n') : '(비어 있음)',
    '이미 사기로 한 것:',
    waiting.length ? waiting.join('\n') : '(없음)',
  ].join('\n');
}

/**
 * Keeps only what can be defended against the user's own inventory.
 *
 * - A "먼저 먹을 것" must name something actually in the fridge. The model is perfectly capable
 *   of inventing a leftover to make a recipe work, and a notification about food the user does
 *   not have is worse than none.
 * - A "살 것" is dropped when that item is already in stock and not about to expire, or is
 *   already on the shopping list. Buying a second tub of tofu is the exact waste this feature
 *   exists to prevent.
 */
export function sanitizePlan(raw: unknown, items: PantryItem[], shopping: ShoppingItem[], today: string): WeekPlan {
  const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const queued = new Set(shopping.filter((s) => !s.done).map((s) => norm(s.name)));

  const useSoon: WeekPlan['useSoon'] = [];
  if (Array.isArray(data.useSoon)) {
    for (const entry of data.useSoon) {
      if (useSoon.length >= MAX_USE_SOON) break;
      if (!entry || typeof entry !== 'object') continue;
      const row = entry as Record<string, unknown>;
      const item = findOwned(clean(row.name, 60), items);
      if (!item) continue;
      const name = item.name;
      if (useSoon.some((u) => norm(u.name) === norm(name))) continue;
      useSoon.push({ name, idea: clean(row.idea, 120) });
    }
  }

  const buy: WeekPlan['buy'] = [];
  if (Array.isArray(data.buy)) {
    for (const entry of data.buy) {
      if (buy.length >= MAX_BUY) break;
      if (!entry || typeof entry !== 'object') continue;
      const row = entry as Record<string, unknown>;
      const name = clean(row.name, 40);
      if (!name || queued.has(norm(name))) continue;
      if (buy.some((b) => norm(b.name) === norm(name))) continue;
      const have = findOwned(name, items);
      if (have) {
        const state = freshness(have.expires, today);
        if (state === 'ok' || state === 'none') continue;
      }
      buy.push({ name, quantity: clean(row.quantity, 20), reason: clean(row.reason, 120) });
    }
  }

  return { summary: clean(data.summary, 240), useSoon, buy };
}

/* ------------------------------------------------------------------ */
/* Reminder                                                            */
/* ------------------------------------------------------------------ */

export type Digest = { title: string; body: string; expired: number; soon: number };

/**
 * The one line the home card and the notification both say.
 *
 * Null when nothing needs attention, so a caller cannot send an empty "all good" ping. Names are
 * the soonest-to-spoil first, capped at three: a notification is read in a second.
 */
export function expiryDigest(items: PantryItem[], today: string): Digest | null {
  const flagged = items
    .map((item) => ({ item, left: daysLeft(item.expires, today), state: freshness(item.expires, today) }))
    .filter((x) => x.state === 'expired' || x.state === 'soon')
    .sort((a, b) => (a.left ?? 0) - (b.left ?? 0));
  if (!flagged.length) return null;

  const expired = flagged.filter((x) => x.state === 'expired').length;
  const soon = flagged.length - expired;
  const names = flagged.slice(0, 3).map((x) => x.item.name);
  const more = flagged.length > 3 ? ` 외 ${flagged.length - 3}개` : '';

  const title =
    expired > 0
      ? `기한이 지난 재료 ${expired}개${soon > 0 ? `, 임박 ${soon}개` : ''}`
      : `${SOON_DAYS}일 안에 먹어야 할 재료 ${soon}개`;
  return { title, body: `${names.join(', ')}${more} — 먼저 드세요.`, expired, soon };
}

import { cadenceLabel, calculateSavings, type Cadence, type Plan } from './plan';
import type { Transaction } from './transactions';

/**
 * 코치 탭 — the pure half.
 *
 * Benchmarked on what budgeting coaches in Korean finance apps publicly describe doing: watch a
 * monthly budget against the *pace* it is being spent at, recommend small saving challenges from
 * recent history, and point out the spending worth a second look (subscriptions above all).
 * Only the feature set is borrowed; every rule, number and sentence here is this project's own.
 *
 * The project's standing rule applies: code decides, wording follows. Nothing in this file calls
 * a model, so everything the 코치 tab shows from here is labelled as calculated, never as AI.
 *
 * "Today" is never the phone's clock. A statement is a snapshot, so every figure is as of the
 * last day the data covers — a budget judged against a calendar the statement has not reached
 * would call everyone frugal.
 */

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');
const daysIn = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};
const prevMonthOf = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`;
};
const roundTo = (value: number, unit: number) => Math.round(value / unit) * unit;

/* ------------------------------------------------------------------ */
/* The month being coached                                             */
/* ------------------------------------------------------------------ */

export type MonthView = {
  /** `YYYY-MM` — the latest month the data reaches. */
  month: string;
  /** The last day with data in that month, `YYYY-MM-DD`. */
  asOf: string;
  daysInMonth: number;
  elapsed: number;
  remaining: number;
};

export function monthView(transactions: Transaction[]): MonthView | null {
  if (!transactions.length) return null;
  const asOf = transactions.reduce((max, t) => (t.date > max ? t.date : max), transactions[0].date);
  const month = asOf.slice(0, 7);
  const daysInMonth = daysIn(month);
  const elapsed = Number(asOf.slice(8, 10));
  return { month, asOf, daysInMonth, elapsed, remaining: daysInMonth - elapsed };
}

const inMonth = (transactions: Transaction[], month: string, throughDay = 31) =>
  transactions.filter((t) => t.date.startsWith(month) && Number(t.date.slice(8, 10)) <= throughDay);

const net = (transactions: Transaction[]) => transactions.reduce((sum, t) => sum + t.amount, 0);

/** Running total by day of month, index 0 = the 1st, through `throughDay`. */
export function cumulative(transactions: Transaction[], month: string, throughDay: number): number[] {
  const byDay = new Array<number>(throughDay).fill(0);
  for (const t of inMonth(transactions, month, throughDay)) byDay[Number(t.date.slice(8, 10)) - 1] += t.amount;
  let running = 0;
  return byDay.map((v) => Math.max(0, (running += v)));
}

/* ------------------------------------------------------------------ */
/* Budget and pace                                                     */
/* ------------------------------------------------------------------ */

export type PaceStatus = 'over' | 'fast' | 'steady' | 'slow';

export type PaceReport = {
  view: MonthView;
  budget: number;
  spent: number;
  /** Where an even spender would be by `asOf`. */
  recommended: number;
  /** spent ÷ recommended. 1.0 is exactly on pace. */
  ratio: number;
  status: PaceStatus;
  /** Month-end total if the rest of the month goes like the part so far. */
  projected: number;
  /** projected − budget; negative when the month ends under. */
  projectedGap: number;
  /** What can be spent per remaining day and still land on the budget. 0 once it is gone. */
  dailyAllowance: number;
  /** What was spent per elapsed day. */
  dailyActual: number;
  /** The budget spread evenly over the month, per day, rounded to 100원. */
  dailyBudget: number;
  /** The data reaches the last day of the month: there is no pace left to correct, only a result. */
  closed: boolean;
  series: {
    mine: number[];
    recommended: number[];
    /** Last month's running total over the same days, when there is a last month. */
    lastMonth: number[] | null;
  };
};

/** Above this share of the recommended pace it is "빠름"; below the mirror, "여유". */
const PACE_BAND = 0.1;

export function paceReport(transactions: Transaction[], budget: number): PaceReport | null {
  const view = monthView(transactions);
  if (!view || !(budget > 0)) return null;

  const mine = cumulative(transactions, view.month, view.elapsed);
  const spent = mine[mine.length - 1] ?? 0;
  const recommended = Math.round((budget * view.elapsed) / view.daysInMonth);
  const ratio = recommended > 0 ? spent / recommended : 0;
  const projected = Math.round((spent / view.elapsed) * view.daysInMonth);

  const status: PaceStatus =
    spent > budget ? 'over' : ratio > 1 + PACE_BAND ? 'fast' : ratio < 1 - PACE_BAND ? 'slow' : 'steady';

  const prev = prevMonthOf(view.month);
  const hasPrev = transactions.some((t) => t.date.startsWith(prev));

  return {
    view,
    budget,
    spent,
    recommended,
    ratio,
    status,
    projected,
    projectedGap: projected - budget,
    dailyAllowance: view.remaining > 0 ? Math.max(0, Math.floor((budget - spent) / view.remaining / 100) * 100) : 0,
    dailyActual: Math.round(spent / view.elapsed),
    dailyBudget: roundTo(budget / view.daysInMonth, 100),
    closed: view.remaining === 0,
    series: {
      mine,
      recommended: mine.map((_, i) => Math.round((budget * (i + 1)) / view.daysInMonth)),
      lastMonth: hasPrev ? cumulative(transactions, prev, Math.min(view.elapsed, daysIn(prev))) : null,
    },
  };
}

/**
 * A starting budget, so the first screen is a judgement and not a form.
 *
 * Last month's total when there is one, otherwise this month's projection — in both cases
 * trimmed 10% and rounded to 만원, because a budget equal to what you already spend coaches
 * nothing. The person can change it; this only has to be a sensible first number.
 */
export function suggestBudget(transactions: Transaction[]): number | null {
  const view = monthView(transactions);
  if (!view) return null;
  const prev = prevMonthOf(view.month);
  const prevTotal = net(inMonth(transactions, prev));
  const base =
    prevTotal > 0 ? prevTotal : (net(inMonth(transactions, view.month, view.elapsed)) / view.elapsed) * view.daysInMonth;
  if (!(base > 0)) return null;
  return Math.max(10_000, roundTo(base * 0.9, 10_000));
}

/* ------------------------------------------------------------------ */
/* 전월 대비                                                            */
/* ------------------------------------------------------------------ */

export type CategoryDelta = {
  category: string;
  now: number;
  /** Last month through the same day of the month; null without a last month. */
  before: number | null;
  delta: number | null;
  count: number;
};

/** This month so far against last month over the same days — like against like. */
export function categoryDeltas(transactions: Transaction[]): CategoryDelta[] {
  const view = monthView(transactions);
  if (!view) return [];
  const prev = prevMonthOf(view.month);
  const hasPrev = transactions.some((t) => t.date.startsWith(prev));
  const now = new Map<string, { total: number; count: number }>();
  const before = new Map<string, number>();
  for (const t of inMonth(transactions, view.month, view.elapsed)) {
    const row = now.get(t.category) ?? { total: 0, count: 0 };
    row.total += t.amount;
    row.count += 1;
    now.set(t.category, row);
  }
  for (const t of inMonth(transactions, prev, view.elapsed)) before.set(t.category, (before.get(t.category) ?? 0) + t.amount);

  return [...now.entries()]
    .filter(([, row]) => row.total > 0)
    .map(([category, row]) => {
      const b = hasPrev ? Math.max(0, before.get(category) ?? 0) : null;
      return { category, now: row.total, before: b, delta: b === null ? null : row.total - b, count: row.count };
    })
    .sort((a, b) => b.now - a.now);
}

/* ------------------------------------------------------------------ */
/* 구독 점검                                                            */
/* ------------------------------------------------------------------ */

export type Subscription = {
  merchant: string;
  monthly: number;
  annual: number;
  months: number;
  /** Why it is worth a look. Empty when it is simply a subscription. */
  flags: ('raised' | 'overlap')[];
  raisedFrom?: number;
};

const VIDEO = ['넷플릭스', 'netflix', '티빙', 'tving', '웨이브', 'wavve', '디즈니', 'disney', '왓챠', '쿠팡플레이', '유튜브', 'youtube', '라프텔'];
const MUSIC = ['멜론', '지니', '플로', 'flo', '스포티파이', 'spotify', '벅스', '애플뮤직', 'apple music'];
const groupOf = (merchant: string) => {
  const key = merchant.toLowerCase();
  if (VIDEO.some((w) => key.includes(w))) return 'video';
  if (MUSIC.some((w) => key.includes(w))) return 'music';
  return null;
};

/**
 * What looks like a subscription: anything categorised 구독, plus any merchant charged exactly
 * once a month for the same amount in two or more months. Two services of the same kind are
 * flagged as an overlap; a price that went up is flagged with what it was.
 */
export function findSubscriptions(transactions: Transaction[]): Subscription[] {
  const byMerchant = new Map<string, Transaction[]>();
  for (const t of transactions) {
    if (t.amount <= 0) continue;
    const list = byMerchant.get(t.merchant) ?? [];
    list.push(t);
    byMerchant.set(t.merchant, list);
  }

  const subs: Subscription[] = [];
  for (const [merchant, list] of byMerchant) {
    const months = new Map<string, number[]>();
    for (const t of list) months.set(t.date.slice(0, 7), [...(months.get(t.date.slice(0, 7)) ?? []), t.amount]);
    const tagged = list.some((t) => t.category === '구독');
    const oncePerMonth = [...months.values()].every((a) => a.length === 1);
    const amounts = [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, a]) => a[0]);
    const recurring = months.size >= 2 && oncePerMonth && new Set(amounts).size <= 2;
    if (!tagged && !recurring) continue;

    const monthly = amounts[amounts.length - 1];
    const previous = amounts.length >= 2 ? amounts[amounts.length - 2] : null;
    const sub: Subscription = { merchant, monthly, annual: monthly * 12, months: months.size, flags: [] };
    if (previous !== null && monthly > previous) {
      sub.flags.push('raised');
      sub.raisedFrom = previous;
    }
    subs.push(sub);
  }

  for (const kind of ['video', 'music']) {
    const same = subs.filter((s) => groupOf(s.merchant) === kind);
    if (same.length >= 2) for (const s of same) s.flags.push('overlap');
  }
  return subs.sort((a, b) => b.monthly - a.monthly);
}

/* ------------------------------------------------------------------ */
/* 식비 — the bridge to the 냉장고 tab                                   */
/* ------------------------------------------------------------------ */

export type FoodReport = {
  /** 장보기 + 배달 + 외식 this month so far. */
  total: number;
  groceries: number;
  delivery: number;
  eatingOut: number;
  /** (배달 + 외식) ÷ total. */
  outsideShare: number;
  deliveryCount: number;
  /** Average 배달 order, rounded to 100원. 0 with no orders. */
  deliveryUnit: number;
};

export function foodReport(transactions: Transaction[]): FoodReport | null {
  const view = monthView(transactions);
  if (!view) return null;
  const rows = inMonth(transactions, view.month, view.elapsed);
  const sum = (category: string) => Math.max(0, net(rows.filter((t) => t.category === category)));
  const groceries = sum('장보기');
  const delivery = sum('배달');
  const eatingOut = sum('외식');
  const total = groceries + delivery + eatingOut;
  if (total <= 0) return null;
  const orders = rows.filter((t) => t.category === '배달' && t.amount > 0);
  return {
    total,
    groceries,
    delivery,
    eatingOut,
    outsideShare: (delivery + eatingOut) / total,
    deliveryCount: orders.length,
    deliveryUnit: orders.length ? roundTo(net(orders) / orders.length, 100) : 0,
  };
}

/* ------------------------------------------------------------------ */
/* 절약 챌린지                                                          */
/* ------------------------------------------------------------------ */

export type ChallengeKind = 'cap' | 'noSpend' | 'cook';

export type Challenge = {
  id: string;
  kind: ChallengeKind;
  emoji: string;
  title: string;
  /** Why this one, in the person's own numbers. */
  reason: string;
  /** For 'cap': the category whose weekly count is capped. */
  category?: string;
  /** cap: at most this many a week. noSpend / cook: at least this many a week. */
  target: number;
  /** The current weekly habit the target is measured against. */
  baseline: number;
  /** Through `calculateSavings`, like every other 절감액 in the app. 0 when it cannot be priced. */
  monthlySaving: number;
  /** What `target` is counted over. A week unless a consultation plan says otherwise. */
  cadence?: Cadence;
  /** Set when a plan priced its own alternative; otherwise `REPLACEMENT_COST` applies. */
  replacementCost?: number;
};

/** What the cheaper alternative is assumed to cost. Stated on the card, not hidden. */
export const REPLACEMENT_COST: Record<string, number> = { 배달: 6000, 외식: 6000, 카페: 500, 편의점: 0 };

const CAP_RULES: { category: string; emoji: string; minWeekly: number; keep: number }[] = [
  { category: '배달', emoji: '🛵', minWeekly: 2, keep: 0.5 },
  { category: '카페', emoji: '☕', minWeekly: 4, keep: 0.6 },
  { category: '편의점', emoji: '🏪', minWeekly: 3, keep: 0.5 },
  { category: '외식', emoji: '🍜', minWeekly: 3, keep: 0.6 },
];

const LOOKBACK_DAYS = 92;

/**
 * Challenges from the last three months (or however much there is).
 *
 * A cap is only offered for a habit that is actually frequent, and the target is a fraction of
 * the person's own weekly count — "배달 주 2번" means nothing to someone who orders once a month,
 * and is impossible for someone who orders daily and is told to stop.
 */
export function recommendChallenges(transactions: Transaction[]): Challenge[] {
  const view = monthView(transactions);
  if (!view) return [];
  const end = Date.parse(`${view.asOf}T00:00:00Z`);
  const recent = transactions.filter((t) => {
    const at = Date.parse(`${t.date}T00:00:00Z`);
    return at <= end && at > end - LOOKBACK_DAYS * DAY_MS;
  });
  if (!recent.length) return [];
  const first = recent.reduce((min, t) => (t.date < min ? t.date : min), recent[0].date);
  const spanDays = Math.round((end - Date.parse(`${first}T00:00:00Z`)) / DAY_MS) + 1;
  const weeks = Math.max(1, spanDays / 7);

  const out: Challenge[] = [];
  for (const rule of CAP_RULES) {
    const rows = recent.filter((t) => t.category === rule.category && t.amount > 0);
    const weekly = rows.length / weeks;
    if (weekly < rule.minWeekly) continue;
    const baseline = Math.round(weekly);
    const target = Math.max(1, Math.floor(weekly * rule.keep));
    if (target >= baseline) continue;
    const unit = roundTo(net(rows) / rows.length, 100);
    const saving = calculateSavings({
      unitAmount: unit,
      frequency: baseline - target,
      replacementCost: REPLACEMENT_COST[rule.category] ?? 0,
      cadence: 'week',
    });
    out.push({
      id: `cap-${rule.category}`,
      kind: 'cap',
      emoji: rule.emoji,
      title: `${rule.category} 주 ${target}번까지`,
      reason: `지금은 주 ${baseline}번, 한 번에 평균 ${unit.toLocaleString('ko-KR')}원이에요`,
      category: rule.category,
      target,
      baseline,
      monthlySaving: saving.monthly,
    });
  }

  /* 집밥: offered when eating is mostly bought ready-made. Progress comes from the 냉장고 tab's
     cook log, which is what ties the two halves of the app together. */
  const food = foodReport(transactions);
  if (food && food.outsideShare >= 0.4) {
    out.push({
      id: 'cook',
      kind: 'cook',
      emoji: '🍳',
      title: '집밥 주 3번',
      reason: `이번 달 식비의 ${Math.round(food.outsideShare * 100)}%가 배달·외식이에요`,
      target: 3,
      baseline: 0,
      monthlySaving: food.deliveryUnit
        ? calculateSavings({ unitAmount: food.deliveryUnit, frequency: 3, replacementCost: REPLACEMENT_COST.배달, cadence: 'week' }).monthly
        : 0,
    });
  }

  /* 무지출 데이: from how many days a week already pass without a charge. */
  const spendDays = new Set(recent.filter((t) => t.amount > 0).map((t) => t.date)).size;
  const quietPerWeek = Math.max(0, 7 - spendDays / weeks);
  if (quietPerWeek < 3) {
    const baseline = Math.round(quietPerWeek);
    out.push({
      id: 'no-spend',
      kind: 'noSpend',
      emoji: '🧘',
      title: `무지출 데이 주 ${baseline + 1}일`,
      reason: baseline === 0 ? '요즘은 거의 매일 결제가 있어요' : `지금은 주 ${baseline}일 정도 지출이 없어요`,
      target: baseline + 1,
      baseline,
      monthlySaving: 0,
    });
  }

  return out.sort((a, b) => b.monthlySaving - a.monthlySaving);
}

export type ChallengeProgress = {
  /** Monday of the week being judged, `YYYY-MM-DD`. */
  weekStart: string;
  /** Days of that week the data covers, 1–7. */
  daysCovered: number;
  count: number;
  target: number;
  /** cap: still within the limit. noSpend / cook: reached the target. */
  state: 'onTrack' | 'done' | 'broken';
  /** Seven marks, Mon–Sun: true where the thing counted happened; null for days not reached. */
  marks: (boolean | null)[];
};

export function weekStartOf(date: string): string {
  const at = new Date(`${date}T00:00:00Z`);
  const back = (at.getUTCDay() + 6) % 7;
  return new Date(at.getTime() - back * DAY_MS).toISOString().slice(0, 10);
}

/** Progress for the week being judged. `cookDates` are `YYYY-MM-DD`. */
export function challengeProgress(
  challenge: Challenge,
  transactions: Transaction[],
  cookDates: string[] = [],
  /** The phone's date. Only 집밥 uses it: cooking is logged live, a statement is not. */
  today?: string,
): ChallengeProgress | null {
  const view = monthView(transactions);
  /* A statement-based challenge is judged in the week the statement ends; 집밥 in the week it
     actually is, or a meal cooked tonight could never count toward a statement from last month. */
  const anchor = challenge.kind === 'cook' && today ? today : view?.asOf;
  if (!anchor) return null;
  const weekStart = weekStartOf(anchor);
  const startAt = Date.parse(`${weekStart}T00:00:00Z`);
  const daysCovered = Math.round((Date.parse(`${anchor}T00:00:00Z`) - startAt) / DAY_MS) + 1;
  const dayOf = (offset: number) => new Date(startAt + offset * DAY_MS).toISOString().slice(0, 10);

  const marks: (boolean | null)[] = [];
  let count = 0;
  for (let i = 0; i < 7; i += 1) {
    if (i >= daysCovered) {
      marks.push(null);
      continue;
    }
    const day = dayOf(i);
    const rows = transactions.filter((t) => t.date === day && t.amount > 0);
    let hit: boolean;
    let n = 0;
    if (challenge.kind === 'cap') {
      n = rows.filter((t) => t.category === challenge.category).length;
      hit = n > 0;
    } else if (challenge.kind === 'noSpend') {
      hit = rows.length === 0;
      n = hit ? 1 : 0;
    } else {
      n = cookDates.filter((d) => d === day).length;
      hit = n > 0;
    }
    count += n;
    marks.push(hit);
  }

  const state =
    challenge.kind === 'cap'
      ? count > challenge.target
        ? 'broken'
        : daysCovered === 7
          ? 'done'
          : 'onTrack'
      : count >= challenge.target
        ? 'done'
        : 'onTrack';
  return { weekStart, daysCovered, count, target: challenge.target, state, marks };
}

/* ------------------------------------------------------------------ */
/* 상담에서 정한 플랜                                                    */
/* ------------------------------------------------------------------ */

/**
 * A finished consultation's plan, taken up as a challenge.
 *
 * `since` is the last day of the statement the plan was made from. Nothing up to that day counts:
 * that spending is what the plan was written about, and judging the plan by it would show a
 * failure before the person had a chance to start.
 */
export type PlanChallenge = { challenge: Challenge; since: string; example: boolean };

/** The plan says how many times to *skip*; a challenge counts how many are left. */
export function planToChallenge(plan: Plan, count: number, periodDays: number): Challenge {
  const days = plan.cadence === 'week' ? 7 : 30;
  const baseline = Math.max(plan.frequency, Math.round((count * days) / Math.max(1, periodDays)));
  const target = baseline - plan.frequency;
  const per = cadenceLabel(plan.cadence);
  return {
    id: 'plan',
    kind: 'cap',
    emoji: '🤝',
    title: target > 0 ? `${plan.category} ${per} ${target}번까지` : `${plan.category} 쉬어 가기`,
    reason: plan.action,
    category: plan.category,
    target,
    baseline,
    monthlySaving: plan.savings.monthly,
    cadence: plan.cadence,
    replacementCost: plan.replacementCost,
  };
}

/** Null until the data holds a week (or month) that began after the plan did. */
export function planProgress(taken: PlanChallenge, transactions: Transaction[]): ChallengeProgress | null {
  const view = monthView(transactions);
  if (!view) return null;
  if (taken.challenge.cadence !== 'month') {
    return weekStartOf(view.asOf) > taken.since ? challengeProgress(taken.challenge, transactions) : null;
  }
  const start = `${view.month}-01`;
  if (start <= taken.since) return null;
  const { category, target } = taken.challenge;
  const count = inMonth(transactions, view.month).filter((t) => t.category === category && t.amount > 0).length;
  const state = count > target ? 'broken' : view.remaining === 0 ? 'done' : 'onTrack';
  return { weekStart: start, daysCovered: view.elapsed, count, target, state, marks: [] };
}

/* ------------------------------------------------------------------ */
/* 소비 인사이트                                                        */
/* ------------------------------------------------------------------ */

export type Insight = {
  id: string;
  emoji: string;
  title: string;
  detail: string;
  /** Where the card leads, when it leads somewhere. */
  link?: 'subscriptions' | 'recipes' | 'analysis';
};

const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`;

/** Up to five things worth knowing, most actionable first. Nothing is shown without a figure. */
export function buildInsights(transactions: Transaction[]): Insight[] {
  const view = monthView(transactions);
  if (!view) return [];
  const out: Insight[] = [];
  const deltas = categoryDeltas(transactions);
  const total = deltas.reduce((sum, d) => sum + d.now, 0);

  const jump = deltas
    .filter((d) => d.delta !== null && d.before !== null && d.before > 0 && d.delta > 10_000 && d.delta / d.before >= 0.2)
    .sort((a, b) => (b.delta ?? 0) - (a.delta ?? 0))[0];
  if (jump) {
    out.push({
      id: 'jump',
      emoji: '📈',
      title: `${jump.category}가 지난달보다 ${won(jump.delta!)} 늘었어요`,
      detail: `지난달 같은 날까지 ${won(jump.before!)}, 이번 달은 ${won(jump.now)}이에요.`,
      link: 'analysis',
    });
  }

  const subs = findSubscriptions(transactions);
  if (subs.length) {
    const monthly = subs.reduce((sum, s) => sum + s.monthly, 0);
    const overlap = subs.filter((s) => s.flags.includes('overlap')).length;
    const raised = subs.filter((s) => s.flags.includes('raised')).length;
    out.push({
      id: 'subs',
      emoji: '🔁',
      title: `정기 구독 ${subs.length}개, 한 달 ${won(monthly)}`,
      detail:
        overlap >= 2
          ? `비슷한 서비스가 ${overlap}개 겹쳐요. 1년이면 ${won(monthly * 12)}이에요.`
          : raised
            ? `요금이 오른 구독이 ${raised}개 있어요. 1년이면 ${won(monthly * 12)}이에요.`
            : `1년이면 ${won(monthly * 12)}이에요. 안 쓰는 건 없는지 확인해 보세요.`,
      link: 'subscriptions',
    });
  }

  const food = foodReport(transactions);
  if (food && food.outsideShare >= 0.4 && food.deliveryCount >= 2) {
    out.push({
      id: 'food',
      emoji: '🍳',
      title: `식비의 ${Math.round(food.outsideShare * 100)}%가 배달·외식이에요`,
      detail: `배달 ${food.deliveryCount}번, 한 번에 평균 ${won(food.deliveryUnit)}. 냉장고 재료로 한 끼만 바꿔도 달라져요.`,
      link: 'recipes',
    });
  }

  const small = deltas.filter((d) => d.count >= 8 && d.now / d.count < 6000).sort((a, b) => b.now - a.now)[0];
  if (small) {
    out.push({
      id: 'small',
      emoji: '🪙',
      title: `${small.category} ${small.count}번, 모이니 ${won(small.now)}`,
      detail: `한 번에 ${won(roundTo(small.now / small.count, 100))}꼴이라 눈에 안 띄지만 합치면 커요.`,
      link: 'analysis',
    });
  }

  const top = deltas[0];
  if (top && total > 0) {
    out.push({
      id: 'top',
      emoji: '🥇',
      title: `가장 많이 쓴 곳은 ${top.category}`,
      detail: `${won(top.now)}, 이번 달 지출의 ${Math.round((top.now / total) * 100)}%예요.`,
      link: 'analysis',
    });
  }
  return out.slice(0, 5);
}

/* ------------------------------------------------------------------ */
/* 코치의 한마디                                                        */
/* ------------------------------------------------------------------ */

/** 꼼꼼: says the number and what to do. 다정: says the same facts, encouragingly. */
export type CoachStyle = 'strict' | 'warm';

export const COACH_STYLES: { value: CoachStyle; name: string; emoji: string; blurb: string }[] = [
  { value: 'strict', name: '꼼꼼 코치', emoji: '🧐', blurb: '숫자로 짚어 주고 할 일을 딱 정해 줘요' },
  { value: 'warm', name: '다정 코치', emoji: '🤗', blurb: '같은 내용을 응원하는 말투로 알려 줘요' },
];

/**
 * The line at the top of the 코치 tab. Both styles are built from the same report, so the
 * figures cannot differ between them — only the voice does.
 */
export function coachLine(report: PaceReport, style: CoachStyle): { headline: string; detail: string } {
  const { status, view, projectedGap, dailyAllowance, budget, spent } = report;
  const left = won(Math.max(0, budget - spent));
  const strict = style === 'strict';

  /* A finished month gets a result and a next step. "남은 0일" is not advice. */
  if (report.closed) {
    const perDay = won(report.dailyBudget);
    if (spent > budget) {
      const over = won(spent - budget);
      return strict
        ? { headline: `이번 달은 예산을 ${over} 넘겼어요`, detail: `한 달이 끝났어요. 다음 달은 하루 ${perDay} 안으로 써야 예산에 맞아요.` }
        : { headline: `이번 달은 ${over} 더 썼어요`, detail: `한 달 동안 수고했어요. 다음 달은 하루 ${perDay}을 목표로 같이 해 봐요.` };
    }
    return strict
      ? { headline: '예산 안에서 마감했어요', detail: `${left} 남겼어요. 다음 달도 하루 ${perDay} 페이스를 유지하세요.` }
      : { headline: '예산 지키기 성공이에요 🎉', detail: `${left}이나 남겼어요. 다음 달도 지금처럼만 하면 돼요.` };
  }

  if (status === 'over') {
    const over = won(spent - budget);
    return strict
      ? { headline: `예산을 ${over} 넘겼어요`, detail: `남은 ${view.remaining}일은 꼭 필요한 지출만 하세요. 다음 달 예산도 다시 잡아야 해요.` }
      : { headline: `이번 달은 예산을 조금 넘었어요`, detail: `${over} 초과예요. 남은 ${view.remaining}일만 천천히 가도 다음 달이 훨씬 편해져요.` };
  }
  if (status === 'fast') {
    return strict
      ? {
          headline: '지출 속도가 빨라요',
          detail: `이대로면 월말에 ${won(projectedGap)} 초과예요. 오늘부터 하루 ${won(dailyAllowance)} 안으로 쓰세요.`,
        }
      : {
          headline: '조금만 속도를 늦춰 볼까요?',
          detail: `이대로면 ${won(projectedGap)} 넘을 것 같아요. 하루 ${won(dailyAllowance)}씩이면 충분히 맞출 수 있어요.`,
        };
  }
  if (status === 'slow') {
    return strict
      ? { headline: '예산보다 덜 쓰고 있어요', detail: `${left} 남았어요. 하루 ${won(dailyAllowance)}까지 써도 예산 안이에요.` }
      : { headline: '아주 잘하고 있어요 👏', detail: `${left}이나 남았어요. 하루 ${won(dailyAllowance)}까지는 마음 편히 써도 돼요.` };
  }
  return strict
    ? { headline: '계획한 속도 그대로예요', detail: `${left} 남았어요. 하루 ${won(dailyAllowance)}을 넘기지 않으면 돼요.` }
    : { headline: '딱 좋은 페이스예요', detail: `${left} 남았어요. 지금처럼 하루 ${won(dailyAllowance)} 정도면 무난히 도착해요.` };
}

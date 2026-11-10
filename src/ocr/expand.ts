import type { ExtractedRow } from './types';

/**
 * Turning a card app's front page into a month.
 *
 * The home screen of every Korean card app shows 이번 달 사용금액 and a breakdown beneath it.
 * That is the cheapest honest data this app can get — one fingerprint, one screenshot, no menu
 * and no download — and it is the wrong shape: totals, where everything downstream wants
 * transactions.
 *
 * So each category total is spread back into the purchases it plausibly came from. 배달 430,000원
 * becomes about twenty orders of about twenty-two thousand, because that is what 430,000원 of
 * delivery is. The amounts are real — read off the user's own card app — and the counts are
 * arithmetic, which is the opposite way round from the three-question start where the counts are
 * stated and the amounts assumed.
 *
 * That distinction matters more than it looks, because the coaches reason about repetition:
 * "18번 반복됐다" is a claim. Here it is derived from a real total and a typical price rather
 * than read off a screen, so the month is labelled an estimate wherever it is shown and the
 * caveat travels to the coaches with the figures. What the plan is ultimately priced on — the
 * category total and the per-occurrence cost — is the part that came from the card company.
 */

/**
 * What one occurrence of each thing costs, used only to turn a total into a count.
 *
 * Matched loosely because card companies do not agree on category names: 현대 says 식음료,
 * 신한 says 요식업, KB says 외식. The substring test is deliberately generous, and anything
 * unmatched falls back to a mid-range figure rather than being dropped — a category we cannot
 * name is still money that was spent.
 */
const TYPICAL: [string[], number][] = [
  [['배달', '딜리버리'], 22000],
  /* Before 카페, and without a bare '음료' in it: 식음료 is what 현대 calls restaurants, and a
     substring test that reached '음료' first priced a month of dinners as coffee — four times
     the occurrences, in a figure the coaches state out loud as a repetition count. */
  [['식음료', '식비', '외식', '요식', '음식점', '음식'], 18000],
  [['카페', '커피', '음료전문'], 4800],
  [['편의점', 'cvs'], 4500],
  [['교통', '대중교통', '버스', '지하철'], 2900],
  [['택시'], 12000],
  [['주유', '충전'], 65000],
  [['마트', '장보기', '식료품', '슈퍼'], 48000],
  [['쇼핑', '패션', '의류', '백화점', '온라인'], 55000],
  [['구독', '정기결제', '멤버십'], 11000],
  [['문화', '영화', '도서', '여가'], 16000],
  [['의료', '병원', '약국'], 25000],
  [['통신', '요금'], 66000],
];

const GENERIC_UNIT = 25000;

/** The per-occurrence figure for a category name as the card company spells it. */
export function typicalUnit(label: string): number {
  const name = label.replace(/\s+/g, '').toLowerCase();
  for (const [keys, amount] of TYPICAL) {
    if (keys.some((key) => name.includes(key))) return amount;
  }
  return GENERIC_UNIT;
}

/** Fixed monthly charges that happen once, however large the total. */
const ONE_OFF = ['통신', '요금', '보험', '연회비', '월세'];

const isOneOff = (label: string) => ONE_OFF.some((key) => label.replace(/\s+/g, '').includes(key));

/**
 * How many purchases a total stands for.
 *
 * Capped at forty because past that the count stops being a statement about someone's life and
 * starts being a statement about the division — and a category claimed to repeat sixty times is
 * a claim the coaches would reason from.
 */
function occurrences(label: string, amount: number): number {
  if (isOneOff(label)) return 1;
  const unit = typicalUnit(label);
  return Math.max(1, Math.min(40, Math.round(amount / unit)));
}

/** Spreads n dates across the month, evenly enough to look like a life rather than a loop. */
function spread(times: number, month: string): string[] {
  const days: string[] = [];
  const step = 28 / Math.max(1, times);
  for (let index = 0; index < times; index += 1) {
    const day = Math.min(28, Math.max(1, Math.round(index * step) + 1));
    days.push(`${month}-${String(day).padStart(2, '0')}`);
  }
  return days;
}

/** The month a front-page capture is about, as YYYY-MM. Today's, since the page says 이번 달. */
export function currentMonth(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Expands every category total in `rows` into the transactions it stands for.
 *
 * Returns the original rows plus the derived ones. The totals are kept rather than replaced:
 * the review screen shows them under 카드사가 보여준 합계, which is what lets someone check the
 * reconstruction against the figure their card app actually printed.
 *
 * Rows that already describe purchases are left alone, and a front page that happened to show
 * a few recent ones keeps them — those are read, not derived, and the deduplicating reconciler
 * is what stops them being counted twice.
 */
export function expandTotals(rows: ExtractedRow[], month: string = currentMonth()): ExtractedRow[] {
  const derived: ExtractedRow[] = [];
  let counter = 0;

  for (const row of rows) {
    if (row.kind !== 'categoryTotal') continue;
    const label = row.label?.trim();
    const amount = typeof row.amount === 'number' ? Math.abs(row.amount) : 0;
    if (!label || amount <= 0) continue;

    const times = occurrences(label, amount);
    const each = Math.round(amount / times);
    if (each <= 0) continue;

    for (const date of spread(times, month)) {
      derived.push({
        id: `derived-${(counter += 1)}`,
        kind: 'transaction',
        /* Below the review threshold on purpose: these are the rows the user should look at,
           because no one read them off anything. */
        confidence: 0.5,
        sourceImage: row.sourceImage,
        date,
        merchant: label,
        issuerCategory: label,
        amount: each,
      });
    }
  }

  return [...rows, ...derived];
}

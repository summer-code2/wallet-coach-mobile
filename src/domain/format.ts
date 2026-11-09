/** Korean won, rounded to whole units — amounts below 1원 never matter here. */
export const won = (value: number) => `${new Intl.NumberFormat('ko-KR').format(Math.round(value))}원`;

/**
 * Whether a word ends in a 받침, which is what every Korean particle pair turns on.
 *
 * Hangul syllables are laid out so this is arithmetic rather than a lookup: the block runs from
 * 가 (0xAC00) in groups of 28, and the last of those 28 is the one with no final consonant.
 * A word ending in anything else — a digit, a Latin letter, punctuation — falls back to the
 * no-받침 form, which is the right guess for the only case that occurs here (a category name
 * the user typed).
 */
function hasFinalConsonant(word: string): boolean {
  const last = word.trim().at(-1);
  if (!last) return false;
  const code = last.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return false;
  return (code - 0xac00) % 28 !== 0;
}

/**
 * A noun with the right particle attached.
 *
 * These were hardcoded. "지키겠다고 하신 카페는 그대로 두고 배달를 골랐어요" is what that produces
 * when the category happens to end in a 받침 — correct for 카페, wrong for 배달, 편의점, 교통,
 * and every other category that does. Three of the five categories in a typical statement take
 * the other form, so this was visible in most consultations.
 *
 *   particle('배달', '을를')  → '배달을'
 *   particle('카페', '을를')  → '카페를'
 */
export function particle(word: string, pair: '을를' | '은는' | '이가' | '과와' | '으로로'): string {
  const closed = hasFinalConsonant(word);
  const forms: Record<typeof pair, [string, string]> = {
    /* [받침 있음, 받침 없음] */
    을를: ['을', '를'],
    은는: ['은', '는'],
    이가: ['이', '가'],
    과와: ['과', '와'],
    /* ㄹ 받침 takes 로, not 으로 — 서울로, but 집으로. */
    으로로: ['으로', '로'],
  };
  if (pair === '으로로' && closed && word.trim().at(-1) && (word.trim().charCodeAt(word.trim().length - 1) - 0xac00) % 28 === 8) {
    return `${word}로`;
  }
  return `${word}${forms[pair][closed ? 0 : 1]}`;
}

export const daysBetween = (from: string, to: string) => {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 0;
  return Math.round((end - start) / 86_400_000) + 1;
};

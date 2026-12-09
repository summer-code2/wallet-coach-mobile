import { compareHousehold, HOUSEHOLD_SOURCE } from '../household';
import type { Entry, Facts, Finding } from './types';

/**
 * Checks that the numbers in the analyst's observation actually appear in this user's data.
 *
 * The analyst is the one role whose output nothing could previously verify. A plan gets
 * `assertGrounded`, a verdict gets recomputed in code — but an observation was accepted as long
 * as it named a category that exists. Its prompt *demands* a figure ("수치를 반드시 하나 이상
 * 인용"), so a model that cannot find one will produce one, and because the strategist is then
 * instructed to answer that observation, one invented number becomes the stated reason for the
 * whole plan.
 *
 * The test is deliberately permissive about *which* figure: anything the statement can support
 * for that category counts, including the obvious derivations a person would make (a percentage
 * of the count, a per-month figure, a rounded won amount). What it refuses is a number that
 * corresponds to nothing — the "12번" when the data says 9, the 25,000원 for a category whose
 * every total is in the thousands.
 *
 * Returns `null` when the observation is defensible, or a sentence naming the offending number.
 * That sentence is handed straight back to the model on the repair attempt.
 */

/**
 * Numbers below this are ordinary prose ("두 번", "한 잔") and carry no claim worth checking.
 *
 * It was 2, which excluded only 0 and 1 — so the very examples the comment gives were still
 * being checked, and the most natural sentence the analyst can write about a repeat day was
 * rejected by it: "같은 날 2번 이상 쓴 날이 12일이에요" fails on the 2, because 2 is a threshold
 * in the *definition* of `repeatDays` rather than a figure in the rollups. That cost a repair
 * round and showed the user a "검증을 통과하지 못해" note on a turn that was entirely correct.
 *
 * 3 is the smallest value that matches the stated intent. The claim it gives up — "2번 쓰셨어요"
 * when the truth is 41 — is one the strategist's own bounds would catch downstream anyway, and
 * no live run has produced it.
 */
const TRIVIAL = 3;

/** Won amounts are quoted loosely; anything within this fraction of a real figure is the same claim. */
const MONEY_TOLERANCE = 0.02;

const plain = (raw: string) => Number(raw.replace(/,/g, ''));

/**
 * Pulls every number out of a sentence, including 1,234, 12.5 and the Korean 만/억 compounds.
 *
 * The compounds matter more than they look. A live gpt-5.4 run wrote "10월 지출이 49만9,500원"
 * — a perfectly correct quotation of 499,500 — and a naive scan reads that as two numbers, 49 and
 * 9,500, neither of which is in the data. The verifier would then reject a true observation and
 * burn a repair attempt on it. So the compound is consumed first and replaced by its value.
 */
export function numbersIn(text: string): number[] {
  const values: number[] = [];

  const rest = text
    // 1억2,000만3,000 and the shorter forms of it
    .replace(/(\d[\d,]*)\s*억(?:\s*(\d[\d,]*)\s*만)?(?:\s*(\d[\d,]*))?/g, (_, 억, 만, 나머지) => {
      values.push(plain(억) * 100_000_000 + (만 ? plain(만) * 10_000 : 0) + (나머지 ? plain(나머지) : 0));
      return ' ';
    })
    // 49만9,500 and 5만. A digit has to sit immediately before 만, so "주 1회만" is untouched.
    .replace(/(\d[\d,]*)\s*만\s*(\d[\d,]*)?/g, (_, 만, 나머지) => {
      values.push(plain(만) * 10_000 + (나머지 ? plain(나머지) : 0));
      return ' ';
    });

  for (const raw of rest.match(/\d[\d,]*(?:\.\d+)?/g) ?? []) values.push(plain(raw));
  return values.filter((value) => Number.isFinite(value));
}

/**
 * Every figure the statement can defend for one category.
 *
 * Counts and days are exact. Money is kept separately because it is matched with a tolerance —
 * "약 20만원" for 199,630원 is a fair description, not a fabrication.
 */
function defensible(facts: Facts, category: string): { exact: Set<number>; money: number[] } {
  const exact = new Set<number>();
  const money: number[] = [];

  const add = (value: number) => {
    if (Number.isFinite(value)) exact.add(Math.round(value));
  };

  exact.add(facts.periodDays);
  add(facts.periodDays / 7);
  exact.add(facts.fileCount);
  if (facts.monthlyIncome) money.push(facts.monthlyIncome);

  const summary = facts.categories.find((item) => item.category === category);
  if (summary) {
    exact.add(summary.count);
    money.push(Math.abs(summary.total));
    money.push(Math.abs(summary.total) / Math.max(1, summary.count));
    // Per-month and per-week scaling, which the prompt itself encourages.
    money.push((Math.abs(summary.total) * 30) / Math.max(1, facts.periodDays));
    money.push((Math.abs(summary.total) * 7) / Math.max(1, facts.periodDays));
    add((summary.count * 7) / Math.max(1, facts.periodDays));
    add((summary.count * 30) / Math.max(1, facts.periodDays));

    const everything = facts.categories.reduce((sum, item) => sum + Math.max(0, item.total), 0);
    if (everything > 0) add((Math.max(0, summary.total) / everything) * 100);
    if (facts.monthlyIncome) {
      add(((Math.abs(summary.total) * 30) / Math.max(1, facts.periodDays) / facts.monthlyIncome) * 100);
    }
  }

  const repeated = facts.repeated.find((item) => item.category === category);
  if (repeated) {
    exact.add(repeated.count);
    money.push(Math.abs(repeated.total));
  }

  const pattern = facts.patterns.find((item) => item.category === category);
  if (pattern) {
    for (const value of [
      pattern.count,
      pattern.activeDays,
      pattern.repeatDays,
      pattern.mostInOneDay,
      pattern.weekdayCount,
      pattern.weekendCount,
    ]) {
      exact.add(value);
    }
    money.push(Math.abs(pattern.total));
    const total = pattern.weekdayCount + pattern.weekendCount;
    if (total > 0) {
      add((pattern.weekendCount / total) * 100);
      add((pattern.weekdayCount / total) * 100);
    }
    if (pattern.count > 0) add((pattern.repeatDays / pattern.count) * 100);
    for (const band of pattern.bands ?? []) {
      exact.add(band.count);
      money.push(Math.abs(band.total));
      if (pattern.count > 0) add((band.count / pattern.count) * 100);
    }
  }

  for (const row of facts.weekdays ?? []) {
    exact.add(row.count);
  }
  for (const row of facts.monthly ?? []) {
    money.push(Math.abs(row.total));
    exact.add(row.count);
  }
  const spread = facts.unitSpread?.find((item) => item.category === category);
  if (spread) {
    money.push(spread.median, spread.p90);
  }
  /* Official statistics, only for the survey line this category belongs to: the average for 식사비
     says nothing about 교통, so quoting it there is still an invented number. */
  if (facts.householdSize) {
    const line = compareHousehold(facts.categories, facts.periodDays, facts.householdSize).find((item) =>
      item.categories.includes(category),
    );
    if (line) {
      money.push(line.average, line.mine, Math.abs(line.gap));
      add(line.percent);
      add(Math.abs(line.percent - 100));
      exact.add(HOUSEHOLD_SOURCE.year);
    }
  }

  return { exact, money };
}

/**
 * A number the user themselves said.
 *
 * "커피는 하루 두 잔 마셔요" makes 2 a legitimate figure for the analyst to repeat back even
 * though it appears nowhere in the rollups.
 */
function saidByUser(entries: Entry[]): Set<number> {
  const said = new Set<number>();
  for (const entry of entries) {
    if (entry.speaker !== 'user') continue;
    for (const value of numbersIn(entry.message)) said.add(Math.round(value));
  }
  return said;
}

export function verifyObservation(finding: Finding, facts: Facts, entries: Entry[]): string | null {
  if (!facts.categories.some((item) => item.category === finding.category)) {
    return `"${finding.category}"는 이 내역의 카테고리가 아닙니다.`;
  }

  const { exact, money } = defensible(facts, finding.category);
  const fromUser = saidByUser(entries);

  for (const value of numbersIn(finding.observation)) {
    if (value < TRIVIAL) continue;
    if (exact.has(Math.round(value)) || fromUser.has(Math.round(value))) continue;
    // A won figure only has to be close; a count has to be right.
    if (money.some((real) => real > 0 && Math.abs(real - value) <= Math.max(1, real * MONEY_TOLERANCE))) continue;
    // Thousands are commonly rounded off in speech: 199,630원 described as "20만원".
    if (money.some((real) => real >= 1000 && Math.abs(real - value) <= real * 0.05)) continue;

    return `관찰에 쓴 숫자 ${value.toLocaleString('ko-KR')}이(가) ${finding.category} 집계에 없습니다. 입력에 실제로 있는 수치만 인용하세요.`;
  }

  return null;
}

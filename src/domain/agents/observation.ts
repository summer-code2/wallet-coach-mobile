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

/** Numbers below this are ordinary prose ("두 번", "한 잔") and carry no claim worth checking. */
const TRIVIAL = 2;

/** Won amounts are quoted loosely; anything within this fraction of a real figure is the same claim. */
const MONEY_TOLERANCE = 0.02;

/** Pulls every number out of a sentence, including 1,234 and 12.5 forms. */
export function numbersIn(text: string): number[] {
  const found = text.match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  return found
    .map((raw) => Number(raw.replace(/,/g, '')))
    .filter((value) => Number.isFinite(value));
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

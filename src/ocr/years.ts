import type { ExtractedRow } from './types';

/** The year a row carries when the model could see the day but no year anywhere on screen. */
export const UNKNOWN_YEAR = '0000-';

/**
 * Puts a year on the rows that came back without one.
 *
 * Card apps print "10.02", not "2026.10.02" — the year lives in the screen's header, and on a
 * piece cut from the middle of a long capture that header is not in the picture. The model is
 * told to return `0000-MM-DD` when it cannot see a year rather than to invent one, and the
 * guess is made here instead, out of evidence the import actually has:
 *
 *  1. a year read off another piece of the same import — the header piece usually has it;
 *  2. failing that, whichever of this year or last year puts the date in the past, because a
 *     statement records money already spent and a future date is always wrong.
 *
 * Case 2 is an inference rather than a reading, so those rows have their confidence capped
 * below `NEEDS_REVIEW`: the user is shown them and asked, instead of being told.
 *
 * Getting this wrong is quiet and expensive — a row filed under the wrong year falls outside
 * the analysis period and simply stops being counted, with no error anywhere.
 */
export function resolveYears(rows: ExtractedRow[], now: Date = new Date()): ExtractedRow[] {
  const seen = rows
    .map((row) => row.date)
    .filter((date): date is string => typeof date === 'string' && !date.startsWith(UNKNOWN_YEAR))
    .map((date) => date.slice(0, 4));

  // The most frequent year wins: one misread year should not relabel the whole statement.
  const tally = new Map<string, number>();
  for (const year of seen) tally.set(year, (tally.get(year) ?? 0) + 1);
  const fromImport = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  const thisYear = now.getFullYear();

  return rows.map((row) => {
    if (!row.date?.startsWith(UNKNOWN_YEAR)) return row;
    const monthDay = row.date.slice(5);

    if (fromImport) return { ...row, date: `${fromImport}-${monthDay}` };

    const year = new Date(`${thisYear}-${monthDay}`) > now ? thisYear - 1 : thisYear;
    return { ...row, date: `${year}-${monthDay}`, confidence: Math.min(row.confidence, 0.5) };
  });
}

import { classifyMerchant, isSpendingCategory } from '../domain/categorize';
import type { DuplicatePair, ExtractedRow, Reconciled } from './types';
import { NEEDS_REVIEW } from './types';
import type { Transaction } from '@/domain/transactions';

/**
 * Turns a pile of rows read off several images into something that can be analysed.
 *
 * **This is real logic, not a mock.** Whatever produces the rows — a stub, a cloud model, or
 * on-device OCR later — everything here runs unchanged and is unit-tested. Replacing the
 * extractor does not change a line of it.
 *
 * Four jobs, in order:
 *
 *  1. Keep only the rows that are purchases. Category subtotals and the month figure are set
 *     aside for comparison; counting them is how a statement gets read as twice its size.
 *  2. Remove the same purchase appearing in two images. Scroll captures overlap by design.
 *  3. Add up what is left and compare it with what the card app itself claimed.
 *  4. Decide whether this is a whole month or a fragment, and say which.
 */

/** Two rows are the same purchase when all four of these agree. */
const identity = (row: ExtractedRow) =>
  `${row.date ?? ''}|${row.time ?? ''}|${(row.merchant ?? '').replace(/\s+/g, '')}|${row.amount ?? ''}`;

/**
 * How far the transaction sum may fall short of the card app's own total before this stops
 * being "a whole month, read slightly imperfectly".
 *
 * 2% or 1,000원, whichever is larger. The absolute floor matters for small months, where a 2%
 * tolerance would be a few hundred won and a single rounding difference would flag a clean read
 * as partial.
 */
const tolerance = (stated: number) => Math.max(1_000, stated * 0.02);

export function reconcile(rows: ExtractedRow[]): Reconciled {
  const categoryTotals = rows.filter((row) => row.kind === 'categoryTotal');
  const monthTotal = rows.find((row) => row.kind === 'monthTotal') ?? null;

  /* 1 — purchases only, and only the ones with enough to be a purchase at all. */
  const candidates = rows.filter(
    (row) => row.kind === 'transaction' && row.date && row.merchant && typeof row.amount === 'number',
  );

  /* 2 — the same purchase seen in two overlapping captures. The higher-confidence read wins. */
  const seen = new Map<string, ExtractedRow>();
  const duplicates: DuplicatePair[] = [];

  for (const row of candidates) {
    const key = identity(row);
    const existing = seen.get(key);
    if (!existing) {
      seen.set(key, row);
      continue;
    }
    const [kept, dropped] = existing.confidence >= row.confidence ? [existing, row] : [row, existing];
    seen.set(key, kept);
    duplicates.push({ kept, dropped });
  }

  const transactions = [...seen.values()].sort(
    (a, b) => (a.date ?? '').localeCompare(b.date ?? '') || (a.time ?? '').localeCompare(b.time ?? ''),
  );

  /* 3 — what the user captured against what the card app said the month was. */
  const transactionSum = transactions.reduce((sum, row) => sum + Math.abs(row.amount ?? 0), 0);
  const categorySum = categoryTotals.reduce((sum, row) => sum + Math.abs(row.amount ?? 0), 0);

  /* The month figure is the better reference when both are present: category subtotals can
     themselves be partially captured, and summing a partial set understates the month. */
  const statedTotal =
    typeof monthTotal?.amount === 'number' ? Math.abs(monthTotal.amount) : categorySum > 0 ? categorySum : null;

  const gap = statedTotal === null ? null : statedTotal - transactionSum;

  /* 4 — is this a month, or a piece of one?
     Only a shortfall counts. Reading *more* than the stated total means the totals themselves
     were partially captured, which is a different problem and not a reason to hedge the coaching. */
  const partial = gap !== null && gap > tolerance(statedTotal ?? 0);

  const months = [...new Set(transactions.map((row) => (row.date ?? '').slice(0, 7)).filter(Boolean))].sort();

  return {
    transactions,
    duplicates,
    uncertain: transactions.filter((row) => row.confidence < NEEDS_REVIEW),
    categoryTotals,
    monthTotal,
    transactionSum,
    statedTotal,
    gap,
    partial,
    months,
  };
}

/**
 * The confirmed rows, as the analysis engine's own type.
 *
 * Called only after the user has reviewed them. `issuerCategory` carries the card company's own
 * label; `category` starts as that label so the first analysis is not a wall of 미분류, and the
 * user's own corrections still override it exactly as they do for an uploaded file.
 *
 * When the card company printed no label — which is most 이용내역 screens — the merchant name is
 * classified here, exactly as the file path does it. Leaving that out is what sent every GS25,
 * CU and 세븐일레븐 in a screenshot to 미분류 and then asked the user to label shops the app has
 * known by name since the first version. A category the app can work out is not a question.
 */
export function toTransactions(rows: ExtractedRow[], fileName: string): Transaction[] {
  return rows
    .filter((row) => row.kind === 'transaction' && row.date && row.merchant && typeof row.amount === 'number')
    .map((row, index) => {
      const amount = row.amount as number;
      const merchant = (row.merchant as string).trim();
      return {
        date: row.date as string,
        ...(row.time ? { time: row.time } : {}),
        merchant,
        /* The card app prints 일시불 / 할부 3개월 under each row in the list being screenshotted,
           and the reader picks it up as the statement's own label. It is how the card was
           charged, not what was bought — and since it is true of nearly every row, it became the
           biggest "category" in the month and the first thing the analyst pointed at. */
        category: (isSpendingCategory(row.issuerCategory) ? row.issuerCategory?.trim() : null) ||
          classifyMerchant(merchant) ||
          '미분류',
        ...(isSpendingCategory(row.issuerCategory) ? { issuerCategory: row.issuerCategory!.trim() } : {}),
        amount: Math.abs(amount),
        // 1-based and stable, so a row on screen can be traced back to its position in the list.
        sourceRow: index + 1,
        sourceFile: fileName,
        kind: 'spend' as const,
      };
    });
}

/**
 * The caveats this capture should put in front of the coaches.
 *
 * They land in `Facts.caveats`, which the analyst's prompt is told to treat as limits on how
 * confidently it may speak (see `src/domain/agents/roles.ts`). This is how "I only captured half
 * the month" reaches the advice instead of being silently averaged away.
 */
export function captureCaveats(result: Reconciled): string[] {
  const caveats: string[] = [];
  const won = (value: number) => `${Math.round(value).toLocaleString('ko-KR')}원`;

  if (result.partial && result.gap !== null) {
    caveats.push(`화면에 보이던 합계보다 ${won(result.gap)} 적게 읽혔습니다 (일부 거래 누락 가능)`);
  }
  if (result.uncertain.length) {
    caveats.push(`인식이 불확실해 사용자가 확인한 거래 ${result.uncertain.length}건`);
  }
  if (result.months.length > 1) {
    caveats.push(`${result.months.join(', ')} 거래가 섞여 있습니다`);
  }
  return caveats;
}

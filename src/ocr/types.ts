/**
 * What an image of a card statement yields, before anyone decides to trust it.
 *
 * Deliberately separate from `Transaction`. A row read off a screenshot is a *claim* — it has a
 * confidence, it came from a particular image, and it might not be a transaction at all: card
 * apps put category subtotals and a month total on the same screen as the individual purchases.
 * Promoting all of it to `Transaction` is how a statement gets counted twice.
 *
 * Nothing becomes a `Transaction` until the user has seen it and confirmed it.
 */

/**
 * What a row actually is.
 *
 * This distinction is the single most important thing in this module. 현대카드's 소비분류 screen
 * shows "카페 64,100원" directly above the eleven café purchases that add up to it. Reading both
 * as spending doubles the month.
 */
export type RowKind =
  /** A single purchase: a date, a merchant and an amount. */
  | 'transaction'
  /** A category subtotal. Used only to check the transactions against. Never counted. */
  | 'categoryTotal'
  /** The month's headline figure. Used only to check against. Never counted. */
  | 'monthTotal';

export type ExtractedRow = {
  id: string;
  kind: RowKind;
  /**
   * 0–1. Anything below `NEEDS_REVIEW` is surfaced to the user before anything else, because a
   * misread amount produces an analysis that is wrong in a way nothing downstream can detect.
   */
  confidence: number;
  /** Index into the images the user picked, so a row can be traced back to what it came from. */
  sourceImage: number;

  /* transaction rows */
  date?: string;
  time?: string;
  merchant?: string;
  amount?: number;
  /** The card company's own classification, kept separate from this app's. */
  issuerCategory?: string;

  /* total rows */
  label?: string;
};

/** Below this, the row is shown to the user for confirmation before anything is computed. */
export const NEEDS_REVIEW = 0.85;

export type ExtractionSource = 'mock' | 'cloud' | 'device';

export type Extraction = {
  rows: ExtractedRow[];
  /**
   * How these rows were produced. Carried all the way to the screen: a demo must never be able
   * to present invented rows as something read off the user's own statement.
   */
  source: ExtractionSource;
  /** File names of the images, in pick order. */
  images: string[];
};

/** A pair of rows the reconciler believes describe the same purchase. */
export type DuplicatePair = { kept: ExtractedRow; dropped: ExtractedRow };

export type Reconciled = {
  /** Deduplicated transaction rows, oldest first. */
  transactions: ExtractedRow[];
  /** Removed as duplicates — shown to the user so the removal is visible, not silent. */
  duplicates: DuplicatePair[];
  /** Rows the user should look at before confirming. */
  uncertain: ExtractedRow[];
  /** Category subtotals the card app showed. Comparison only. */
  categoryTotals: ExtractedRow[];
  /** The month figure the card app showed, if one was read. Comparison only. */
  monthTotal: ExtractedRow | null;

  /** Sum of the deduplicated transactions. */
  transactionSum: number;
  /** What the card app's own totals say the month was, when they were read. */
  statedTotal: number | null;
  /** statedTotal − transactionSum. Positive means transactions are missing. */
  gap: number | null;

  /**
   * True when the figures do not line up well enough to call this a whole month.
   *
   * Carried into the analysis as a caveat so the coaches hedge rather than announce. A plan built
   * on two thirds of a month that is described as a whole month is worse than no plan.
   */
  partial: boolean;
  /** Months the transactions fall in, for telling the user what range they actually captured. */
  months: string[];
};

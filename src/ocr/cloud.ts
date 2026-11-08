import { postVisionSlice, type VisionRow } from '@/api/client';
import { sliceImages, type Slice } from './slice';
import { resolveYears } from './years';
import type { Extraction, ExtractedRow, RowKind } from './types';
import type { PickedImage } from '@/native/images';

/**
 * Reading the user's screenshots for real.
 *
 * The counterpart to `mock.ts`, and the difference that matters is not that this one works: it
 * is that this one **sends the pictures to OpenAI**. Nothing calls it until the user has agreed
 * to that on this import — the agreement is collected by `app/import/consent.tsx` and the
 * import flow simply does not reach here without it.
 *
 * Shape of the work: the device cuts each screenshot into overlapping pieces (see `slice.ts`,
 * which explains why a long capture cannot be sent whole), each piece is read by one call, and
 * the rows are concatenated in order. Deduplicating the overlap is `reconcile`'s job, not this
 * module's — it already had to do that for people who take overlapping screenshots by hand.
 *
 * A piece that fails does not fail the import. A long statement read as eight pieces where the
 * sixth times out is still seven pieces of real data, and the review screen is built to show
 * the user what was and was not captured. Losing all of it to one network blip would be worse.
 */

let counter = 0;
const id = () => `cloud-${(counter += 1)}`;

/**
 * Promotes one model-read row to an extracted row, or drops it.
 *
 * The drops are the point. A transaction with no amount is not a transaction, and a total with
 * no amount is not a total — rows like that come from a half-visible line at a slice boundary,
 * and the whole row exists intact in the neighbouring slice. Keeping them would put empty rows
 * in front of the user to "confirm", which teaches them to tap through the review screen.
 */
function promote(row: VisionRow, sourceImage: number): ExtractedRow | null {
  if (row.amount === null || !Number.isFinite(row.amount)) return null;

  const kind: RowKind = row.kind;
  const confidence = Math.max(0, Math.min(1, row.confidence));

  if (kind === 'transaction') {
    // Without a date it cannot be placed in a period, and the period is what every figure scales by.
    if (!row.date) return null;
    return {
      id: id(),
      kind,
      confidence,
      sourceImage,
      date: row.date,
      ...(row.time ? { time: row.time } : {}),
      merchant: row.merchant ?? '이름 없음',
      amount: row.amount,
      ...(row.issuerCategory ? { issuerCategory: row.issuerCategory } : {}),
    };
  }

  return {
    id: id(),
    kind,
    confidence,
    sourceImage,
    amount: row.amount,
    label: row.label ?? (kind === 'monthTotal' ? '이 달 합계' : '합계'),
  };
}

export type CloudProgress = {
  /** 'slicing' while the device is cutting images up, 'reading' once calls are going out. */
  phase: 'slicing' | 'reading';
  done: number;
  total: number;
};

export class CloudExtractError extends Error {}

export async function extractCloud(
  images: PickedImage[],
  onProgress?: (progress: CloudProgress) => void,
): Promise<Extraction> {
  let slices: Slice[];
  try {
    slices = await sliceImages(images, (done, total) => onProgress?.({ phase: 'slicing', done, total }));
  } catch (cause) {
    throw new CloudExtractError(cause instanceof Error ? cause.message : '사진을 준비하지 못했어요.');
  }

  const rows: ExtractedRow[] = [];
  const failures: string[] = [];

  for (const [index, slice] of slices.entries()) {
    onProgress?.({ phase: 'reading', done: index, total: slices.length });
    try {
      const answer = await postVisionSlice(slice);
      for (const row of answer.rows) {
        const promoted = promote(row, slice.sourceImage);
        if (promoted) rows.push(promoted);
      }
    } catch (cause) {
      failures.push(cause instanceof Error ? cause.message : '알 수 없는 오류');
      /* A budget refusal applies to every remaining slice too, so stopping is the honest move —
         grinding through six more certain failures just makes the user wait for the same answer. */
      if (cause instanceof Error && cause.message.includes('예산')) break;
    }
  }
  onProgress?.({ phase: 'reading', done: slices.length, total: slices.length });

  if (!rows.length) {
    throw new CloudExtractError(
      failures.length
        ? `사진을 읽지 못했어요: ${failures[0]}`
        : '사진에서 거래내역을 찾지 못했어요. 이용내역 목록이 보이는 화면인지 확인해 주세요.',
    );
  }

  /* Years are filled in across the whole import rather than per slice: the slice that carries
     the header is the only one that knows the year, and it is rarely the slice that needs it. */
  return { rows: resolveYears(rows), source: 'cloud', images: images.map((image) => image.name) };
}

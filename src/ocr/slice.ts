import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { MAX_SLICES, OVERLAP, planSlices, SLICE_HEIGHT, TARGET_WIDTH } from './slicing';
import type { PickedImage } from '@/native/images';

/**
 * Cutting a statement screenshot into pieces a model can actually read.
 *
 * This is the part that answers "왜 긴 사진을 못 읽어". A cloud vision model scales any image
 * down to fit a fixed box before it looks at it — roughly 2048px on the longest side. A card
 * app screenshot of a month is commonly 1170 × 8000, so sending it whole means it arrives at
 * about 300 × 2048 and every row of Korean text has been squeezed into two or three pixels of
 * height. The model is not failing to read a long image; it is being handed an unreadable one,
 * and no prompt can fix that.
 *
 * So the device does the work first: downscale to a width where the text is still crisp, then
 * cut the strip into overlapping pieces, each short enough to survive unscaled. Each piece is
 * read by its own call and the rows are merged afterwards.
 *
 * Where the cuts fall, and why they overlap, is in `slicing.ts` — kept separate because it is
 * arithmetic worth testing and this file needs a device to run at all.
 */

/** JPEG quality. Statement screenshots are flat UI, so this is visually lossless on text. */
const QUALITY = 0.72;

export { MAX_SLICES, planSlices } from './slicing';
export type { SlicePlan } from './slicing';

export type Slice = {
  base64: string;
  /** Index into the images the user picked. */
  sourceImage: number;
};

export class SliceError extends Error {}

/**
 * Downscales and cuts the images.
 *
 * `onProgress` fires per finished piece so the reading screen can count up honestly instead of
 * animating a bar on a timer.
 */
export async function sliceImages(
  images: PickedImage[],
  onProgress?: (done: number, total: number) => void,
): Promise<Slice[]> {
  const total = planSlices(images).count;
  const out: Slice[] = [];

  for (const [index, image] of images.entries()) {
    if (out.length >= MAX_SLICES) break;

    let base;
    try {
      /* One resize, rendered once, then cropped repeatedly from the result. Resizing inside
         each crop would redo the expensive step for every piece. */
      const context = ImageManipulator.manipulate(image.uri);
      if (image.width > TARGET_WIDTH) context.resize({ width: TARGET_WIDTH });
      base = await context.renderAsync();
    } catch (cause) {
      throw new SliceError(
        `사진을 준비하지 못했어요${cause instanceof Error && cause.message ? `: ${cause.message}` : '.'}`,
      );
    }

    const stride = SLICE_HEIGHT - OVERLAP;
    for (let top = 0; top < base.height; top += stride) {
      if (out.length >= MAX_SLICES) break;

      const height = Math.min(SLICE_HEIGHT, base.height - top);
      /* A final sliver shorter than the overlap is entirely contained in the previous piece. */
      if (height < Math.min(OVERLAP, base.height)) break;

      try {
        const piece = await ImageManipulator.manipulate(base)
          .crop({ originX: 0, originY: top, width: base.width, height })
          .renderAsync();
        const saved = await piece.saveAsync({ format: SaveFormat.JPEG, compress: QUALITY, base64: true });
        if (saved.base64) out.push({ base64: saved.base64, sourceImage: index });
      } catch (cause) {
        throw new SliceError(
          `사진을 자르지 못했어요${cause instanceof Error && cause.message ? `: ${cause.message}` : '.'}`,
        );
      }

      onProgress?.(out.length, total);
      if (height < SLICE_HEIGHT) break;
    }
  }

  if (!out.length) throw new SliceError('사진에서 읽을 부분을 찾지 못했어요.');
  return out;
}

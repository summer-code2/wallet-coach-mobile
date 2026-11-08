import type { PickedImage } from '@/native/images';

/**
 * How a long screenshot gets cut up — the arithmetic, with nothing native in it.
 *
 * Split out from `slice.ts` so it can be tested. The cutting itself needs
 * `expo-image-manipulator`, which only exists on a device; the decisions about *where* to cut
 * are plain numbers, and they are the part that fails silently. A plan that is one piece short
 * drops the bottom of somebody's statement and nothing downstream can tell.
 *
 * Why any of this is needed is in `slice.ts`: a cloud vision model shrinks every image to fit a
 * fixed box before it looks at it, so a 1170 × 8000 capture arrives about 300 × 2048 and the
 * text is gone. The device has to cut it first.
 */

/**
 * Width to downscale to, in pixels.
 *
 * Wide enough that a row of Korean at phone resolution stays legible, narrow enough that a
 * piece stays well inside the model's patch budget. Images already narrower are left alone —
 * upscaling invents detail that was never captured.
 */
export const TARGET_WIDTH = 1000;

/** How tall one piece may be. */
export const SLICE_HEIGHT = 1300;

/**
 * Vertical repetition between neighbouring pieces.
 *
 * Comfortably taller than one statement row, which is what makes cutting safe: a row the
 * boundary runs through appears whole in the next piece. That turns a guaranteed loss into a
 * duplicate, and `reconcile` already removes duplicates — it was written for people who take
 * overlapping screenshots by hand.
 */
export const OVERLAP = 180;

/**
 * The ceiling on pieces for one import.
 *
 * A money limit before it is a technical one: every piece is a paid call, and this is what
 * stops one accidental 30,000px screenshot from spending the whole coaching budget. When it
 * bites the user is told, rather than quietly handed a partial read.
 */
export const MAX_SLICES = 8;

export type SlicePlan = {
  /** How many pieces this set of images will become. */
  count: number;
  /** True when `MAX_SLICES` cut the job short. */
  truncated: boolean;
};

/** Height after the downscale that `sliceImages` will apply. */
export function scaledHeight(image: Pick<PickedImage, 'width' | 'height'>): number {
  const width = image.width || TARGET_WIDTH;
  if (width <= TARGET_WIDTH) return image.height || 0;
  return Math.round((image.height || 0) * (TARGET_WIDTH / width));
}

export function piecesFor(image: Pick<PickedImage, 'width' | 'height'>): number {
  const height = scaledHeight(image);
  if (height <= SLICE_HEIGHT) return 1;
  /* Each piece after the first advances by (SLICE_HEIGHT − OVERLAP), so the count is a stride
     count rounded up — not height / SLICE_HEIGHT, which under-counts and loses the tail. */
  return Math.ceil((height - OVERLAP) / (SLICE_HEIGHT - OVERLAP));
}

/**
 * How many pieces these images would become, without touching them.
 *
 * Used to price an import before the user agrees to it: the consent screen has to say
 * "6조각으로 나눠 보냅니다" and what that costs, and it must not have to decode an image to
 * find out.
 */
export function planSlices(images: Pick<PickedImage, 'width' | 'height'>[]): SlicePlan {
  const total = images.reduce((sum, image) => sum + piecesFor(image), 0);
  return { count: Math.min(total, MAX_SLICES), truncated: total > MAX_SLICES };
}

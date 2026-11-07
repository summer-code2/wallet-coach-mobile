import * as ImagePicker from 'expo-image-picker';

/**
 * Choosing statement screenshots from the photo library.
 *
 * This is the input this redesign is built around. Downloading a spreadsheet means a desktop
 * browser, a card-company login, a menu nobody can find and a file that then has to get onto the
 * phone. Taking a screenshot of the card app is something people already do.
 *
 * **The images stay on the device.** This module hands back URIs and names; nothing here reads
 * the pixels, uploads anything or copies a file into app storage. What happens to them next is
 * decided by the extractor, and the only extractor wired up today is a stub that never opens
 * them at all.
 */

export class ImagePickError extends Error {}

export type PickedImage = {
  uri: string;
  name: string;
  width: number;
  height: number;
  /** Bytes, when the OS reported it. Used to warn about images too large to process. */
  size?: number;
};

/** More than this and the review list stops being reviewable. */
const MAX_IMAGES = 12;

/**
 * Opens the system photo picker.
 *
 * Returns an empty array when the user backs out — a cancel is not an error and must not raise
 * one, because the screen that called this has to go back to exactly how it was.
 */
export async function pickStatementImages(): Promise<PickedImage[]> {
  /*
    No permission request. iOS 14+ hands the limited picker its own sandboxed UI, and
    `launchImageLibraryAsync` does not need library access to use it — asking anyway produces a
    permission dialog for something the user is about to grant per-image by choosing it.
  */
  let result: ImagePicker.ImagePickerResult;
  try {
    result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: MAX_IMAGES,
      // No editing UI: cropping a statement is how a user accidentally cuts off half the rows.
      allowsEditing: false,
      quality: 1,
      exif: false,
    });
  } catch (cause) {
    throw new ImagePickError(
      cause instanceof Error && cause.message ? `사진을 불러오지 못했어요: ${cause.message}` : '사진을 불러오지 못했어요.',
    );
  }

  if (result.canceled || !result.assets?.length) return [];

  return result.assets.map((asset, index) => ({
    uri: asset.uri,
    name: asset.fileName ?? `캡처 ${index + 1}`,
    width: asset.width,
    height: asset.height,
    ...(asset.fileSize ? { size: asset.fileSize } : {}),
  }));
}

/**
 * A tall screenshot is normal here and worth naming.
 *
 * Card apps scroll, so people capture long strips. The number matters because every extraction
 * route has a size ceiling — a cloud model bills by image area and rejects beyond a limit, and an
 * on-device pass gets slower the taller the image — so a long capture has to be split before it
 * is read. The split itself belongs to the extractor; this is the flag that tells the UI to say
 * "긴 이미지" instead of showing a thumbnail nobody can read.
 */
export const isLongCapture = (image: PickedImage) => image.height > image.width * 2.6;

/** Roughly how much of a screen this image covers, for the "읽는 중" progress to feel honest. */
export const captureWeight = (image: PickedImage) => Math.max(1, Math.round(image.height / Math.max(1, image.width) / 2));

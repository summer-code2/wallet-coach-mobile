import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

/**
 * One receipt photo → a base64 JPEG small enough to send.
 *
 * A receipt is a tall, narrow strip of small print, so width is what matters: 1280px keeps
 * thermal-paper text legible and keeps the upload to a few hundred KB. It is one image, not a
 * set of slices — a typical grocery receipt fits, and a very long one is told to be split in two
 * rather than silently truncated.
 *
 * Nothing is copied into app storage; the manipulated file is a temp that the OS reclaims.
 */

export class ReceiptPhotoError extends Error {}

const TARGET_WIDTH = 1280;
const QUALITY = 0.8;

export type ReceiptSource = 'camera' | 'library';

/** Opens the camera or the photo picker. Returns null when the person backs out. */
export async function pickReceiptPhoto(source: ReceiptSource): Promise<string | null> {
  let result: ImagePicker.ImagePickerResult;
  try {
    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        throw new ReceiptPhotoError('카메라 권한이 없어요. 설정에서 허용하거나 앨범에서 골라 주세요.');
      }
      result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1, exif: false });
    } else {
      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: false,
        quality: 1,
        exif: false,
      });
    }
  } catch (cause) {
    if (cause instanceof ReceiptPhotoError) throw cause;
    throw new ReceiptPhotoError(
      cause instanceof Error && cause.message ? `사진을 불러오지 못했어요: ${cause.message}` : '사진을 불러오지 못했어요.',
    );
  }

  const asset = result.canceled ? null : result.assets?.[0];
  if (!asset) return null;

  try {
    const context = ImageManipulator.manipulate(asset.uri);
    if (asset.width > TARGET_WIDTH) context.resize({ width: TARGET_WIDTH });
    const image = await context.renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: QUALITY, base64: true });
    if (!saved.base64) throw new ReceiptPhotoError('사진을 준비하지 못했어요.');
    return saved.base64;
  } catch (cause) {
    if (cause instanceof ReceiptPhotoError) throw cause;
    throw new ReceiptPhotoError(
      `사진을 준비하지 못했어요${cause instanceof Error && cause.message ? `: ${cause.message}` : '.'}`,
    );
  }
}

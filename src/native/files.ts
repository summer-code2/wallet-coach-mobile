import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import type { SourceFile } from '@/domain/parse-file';

/**
 * Getting a card statement off a phone and into memory.
 *
 * On the web this was a drag-and-drop target. A phone has no drag and drop, so the equivalent is
 * the system document browser — which is strictly better here, because the statement the user
 * just downloaded in Safari or received in KakaoTalk is already in Files/iCloud and can be picked
 * straight from it. The outcome is identical: a list of named byte buffers.
 *
 * Two deliberate choices about the bytes:
 *
 *  - They are read into memory and never written anywhere by this app. Nothing is copied into the
 *    app's documents directory, so there is no transaction file to leak or to forget to delete.
 *  - The picker's own cache copy *is* deleted as soon as it has been read. iOS copies the picked
 *    file into the app cache so that other APIs can read it; that copy would otherwise sit in the
 *    sandbox until the OS felt like reclaiming it, which for a file of someone's card history is
 *    not good enough.
 */

/** The document types a card site actually hands out. */
const ACCEPTED = [
  'text/csv',
  'text/comma-separated-values',
  'text/plain',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  /* Several Korean card sites serve their .xls with a generic type, and iCloud Drive reports
     some downloads as octet-stream. Without this the file is greyed out in the picker and the
     user cannot select the statement they are looking straight at. */
  'application/octet-stream',
  'public.comma-separated-values-text',
];

export class PickError extends Error {}

export type PickedFile = SourceFile & { size: number };

/**
 * Opens the system picker and returns the chosen files as bytes.
 *
 * Returns an empty array when the user cancels — a cancel is not an error and must not raise one,
 * because the screen that called this has to go back to exactly how it was.
 */
export async function pickStatements(): Promise<PickedFile[]> {
  let result: DocumentPicker.DocumentPickerResult;
  try {
    result = await DocumentPicker.getDocumentAsync({
      type: ACCEPTED,
      multiple: true,
      copyToCacheDirectory: true,
    });
  } catch (cause) {
    throw new PickError(
      cause instanceof Error && cause.message
        ? '파일을 선택하지 못했습니다: ' + cause.message
        : '파일을 선택하지 못했습니다.',
    );
  }

  if (result.canceled || !result.assets?.length) return [];

  const picked: PickedFile[] = [];
  for (const asset of result.assets) {
    picked.push(await readAsset(asset));
  }
  return picked;
}

async function readAsset(asset: DocumentPicker.DocumentPickerAsset): Promise<PickedFile> {
  /*
    On web the picker hands back a browser File alongside the blob URI, and reading that directly
    is both correct and cheaper than going through the filesystem shim. This branch exists because
    the app is run in a browser to inspect its screens during development; on a device `asset.file`
    is undefined and the native path below is the only one taken.
  */
  if (asset.file) {
    const bytes = new Uint8Array(await asset.file.arrayBuffer());
    return {
      name: asset.name,
      bytes,
      ...(asset.mimeType ? { mimeType: asset.mimeType } : {}),
      size: asset.size ?? bytes.byteLength,
    };
  }

  const handle = new File(asset.uri);

  let bytes: Uint8Array;
  try {
    bytes = await handle.bytes();
  } catch (cause) {
    throw new PickError(
      asset.name + '을 읽지 못했습니다. 파일이 다른 앱에 잠겨 있거나 다운로드가 끝나지 않았을 수 있어요.',
    );
  } finally {
    // The picker's cache copy has served its purpose; it is not left behind.
    discard(handle);
  }

  return {
    name: asset.name,
    bytes,
    ...(asset.mimeType ? { mimeType: asset.mimeType } : {}),
    size: asset.size ?? bytes.byteLength,
  };
}

/** Best-effort deletion. A cache file that cannot be removed must not fail the upload. */
function discard(handle: File) {
  try {
    if (handle.exists) handle.delete();
  } catch {
    /* The OS reclaims the cache directory on its own; nothing further to do here. */
  }
}

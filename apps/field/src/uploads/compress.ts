import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

/**
 * F5: each photo is made smaller on the phone as it is taken, before it is kept (docs/runs/
 * phase4/f5-uploads-push.md point 2): a JPEG whose longest edge is at most 1,600 pixels, at quality
 * 0.7. These are technical values of the app, not client data. The size and SHA-256 that
 * `/files/presign` declares are those of the smaller file; no EXIF is carried (the place and time
 * stay on the photo's row). A drawn signature (PNG) is not compressed again.
 */
export const PHOTO_LONGEST_EDGE = 1600;
export const PHOTO_JPEG_QUALITY = 0.7;

/**
 * The size to resize a photo of `width` by `height` to: the longest edge brought down to
 * `PHOTO_LONGEST_EDGE`, the other edge in proportion; nothing when it is already within it.
 * Only the longest edge is named, so the manipulator keeps the proportion itself.
 */
export function resizeFor(
  width: number,
  height: number,
  longest: number = PHOTO_LONGEST_EDGE,
): { width: number } | { height: number } | undefined {
  if (!(width > 0) || !(height > 0)) return undefined;
  if (Math.max(width, height) <= longest) return undefined;
  return width >= height ? { width: longest } : { height: longest };
}

/** A photo kept on the phone, as the upload declares it. */
export interface CompressedPhoto {
  uri: string;
  contentType: 'image/jpeg';
  size: number;
  sha256: string;
}

/**
 * The camera's photo at `uri` made smaller, its size and SHA-256 read from the file itself (never
 * read whole into JavaScript). The camera's own file is deleted once the smaller one is written,
 * so it is not left in the cache.
 */
export async function compressPhoto(
  uri: string,
  width: number,
  height: number,
): Promise<CompressedPhoto> {
  const context = ImageManipulator.manipulate(uri);
  const size = resizeFor(width, height);
  if (size !== undefined) context.resize(size);
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: PHOTO_JPEG_QUALITY, format: SaveFormat.JPEG });
  const file = new File(saved.uri);
  const sha256 = await file.digest('SHA-256');
  try {
    const original = new File(uri);
    if (original.exists && original.uri !== file.uri) original.delete();
  } catch {
    // The cache may already be emptied; the smaller file is the one kept.
  }
  return { uri: file.uri, contentType: 'image/jpeg', size: file.size, sha256 };
}

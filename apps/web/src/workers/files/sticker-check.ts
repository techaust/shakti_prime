import sharp from 'sharp';
import { MAX_IMAGE_PIXELS } from './reencode-image';

export type StickerCheck =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; reason: 'file_unreadable' | 'file_image_too_large' };

/**
 * A sticker a customer sent on WhatsApp, made ready for the masking every photo of a chat goes
 * through: it must be a WebP by its content, its first picture is taken when it moves, and its clear
 * parts become white, as paper is, so what is written on them can be read by the masking step and by
 * staff in either theme.
 */
export async function checkSticker(input: Uint8Array): Promise<StickerCheck> {
  try {
    const image = sharp(input, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: 'error' });
    if ((await image.metadata()).format !== 'webp') return { ok: false, reason: 'file_unreadable' };
    const flat = await image.flatten({ background: '#ffffff' }).png().toBuffer();
    return { ok: true, bytes: new Uint8Array(flat) };
  } catch (error) {
    const large = error instanceof Error && /pixel limit/i.test(error.message);
    return { ok: false, reason: large ? 'file_image_too_large' : 'file_unreadable' };
  }
}

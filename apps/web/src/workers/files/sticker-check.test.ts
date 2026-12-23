import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { checkSticker } from './sticker-check';

const clear = () =>
  sharp({
    create: { width: 16, height: 16, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  });

describe('a customer’s WhatsApp sticker', () => {
  it('is a WebP by its content, its clear parts made white', async () => {
    const checked = await checkSticker(new Uint8Array(await clear().webp().toBuffer()));
    if (!checked.ok) throw new Error('refused');
    const { data, info } = await sharp(checked.bytes).raw().toBuffer({ resolveWithObject: true });
    expect(info).toMatchObject({ width: 16, height: 16, channels: 3 });
    expect([...data.subarray(0, 3)]).toEqual([255, 255, 255]);
  });

  it('is refused when its bytes are another picture, or none', async () => {
    const png = new Uint8Array(await clear().png().toBuffer());
    expect(await checkSticker(png)).toEqual({ ok: false, reason: 'file_unreadable' });
    expect(await checkSticker(new TextEncoder().encode('RIFF    WEBP'))).toEqual({
      ok: false,
      reason: 'file_unreadable',
    });
  });
});

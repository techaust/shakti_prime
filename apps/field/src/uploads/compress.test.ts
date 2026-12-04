import * as FileSystem from 'expo-file-system';
import * as Manipulator from 'expo-image-manipulator';
import { compressPhoto, PHOTO_JPEG_QUALITY, PHOTO_LONGEST_EDGE, resizeFor } from './compress';

// F5 (docs/runs/phase4/f5-uploads-push.md point 2): a photo is made smaller as it is taken, and
// the upload declares the smaller file's size and SHA-256.

const files = (FileSystem as unknown as { __files: Map<string, { size: number; sha256: string }> })
  .__files;
const resized = (Manipulator as unknown as { __resized: unknown[] }).__resized;

describe('resizeFor', () => {
  it('brings the longest edge down to 1,600 pixels, keeping the proportion', () => {
    expect(PHOTO_LONGEST_EDGE).toBe(1600);
    expect(resizeFor(4000, 3000)).toEqual({ width: 1600 });
    expect(resizeFor(3000, 4000)).toEqual({ height: 1600 });
    expect(resizeFor(4000, 4000)).toEqual({ width: 1600 });
  });

  it('leaves a photo already within it, and a size the camera did not give', () => {
    expect(resizeFor(1600, 1200)).toBeUndefined();
    expect(resizeFor(800, 600)).toBeUndefined();
    expect(resizeFor(0, 0)).toBeUndefined();
    expect(resizeFor(Number.NaN, 3000)).toBeUndefined();
  });
});

describe('compressPhoto', () => {
  beforeEach(() => {
    files.clear();
    resized.length = 0;
  });

  it('keeps the smaller JPEG, declares its own size and SHA-256, and deletes the camera file', async () => {
    files.set('file:///cache/camera.jpg', { size: 4_000_000, sha256: 'camera-hash' });
    files.set('file:///cache/camera.jpg.small.jpg', { size: 310_000, sha256: 'small-hash' });

    const photo = await compressPhoto('file:///cache/camera.jpg', 4000, 3000);

    expect(photo).toEqual({
      uri: 'file:///cache/camera.jpg.small.jpg',
      contentType: 'image/jpeg',
      size: 310_000,
      sha256: 'small-hash',
    });
    expect(resized).toEqual([{ width: 1600 }]);
    expect(files.has('file:///cache/camera.jpg')).toBe(false);
    expect(PHOTO_JPEG_QUALITY).toBe(0.7);
  });

  it('does not resize a small photo, but still saves it as a JPEG', async () => {
    files.set('file:///cache/small.jpg.small.jpg', { size: 90_000, sha256: 'h' });
    const photo = await compressPhoto('file:///cache/small.jpg', 800, 600);
    expect(resized).toEqual([]);
    expect(photo.size).toBe(90_000);
  });
});

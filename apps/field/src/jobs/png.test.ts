import { SIGNATURE_SIZE } from './job-actions';
import { adler32, crc32, encodeGreyPng, hasInk, rasterize, zlibStored } from './png';

/** Node's own zlib, as any PNG reader inflates the image data. */
const zlib = jest.requireActual('node:zlib') as {
  inflateSync: (data: Uint8Array) => Uint8Array;
};
const inflateSync = (data: Uint8Array) => zlib.inflateSync(data);

// F3's PNG encoder (docs/runs/phase4/f3-field-jobs.md point 7): its output read back with Node's
// own zlib, as any PNG reader would inflate it, and its checksums against their published values.

/** The chunks of a PNG: type and data, each CRC checked. */
function chunks(png: Uint8Array) {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const out: { type: string; data: Uint8Array }[] = [];
  let o = 8;
  while (o < png.length) {
    const length = view.getUint32(o);
    const type = String.fromCharCode(...png.subarray(o + 4, o + 8));
    const data = png.subarray(o + 8, o + 8 + length);
    expect(view.getUint32(o + 8 + length)).toBe(crc32(png, o + 4, o + 8 + length));
    out.push({ type, data });
    o += 12 + length;
  }
  return out;
}

/** The pixels of an 8-bit greyscale PNG with no filters, as Node's zlib inflates them. */
function decode(png: Uint8Array): { width: number; height: number; pixels: number[][] } {
  expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const all = chunks(png);
  expect(all.map((c) => c.type)).toEqual(['IHDR', 'IDAT', 'IEND']);
  const header = all[0]?.data ?? new Uint8Array(0);
  const hv = new DataView(header.buffer, header.byteOffset, header.byteLength);
  const width = hv.getUint32(0);
  const height = hv.getUint32(4);
  expect([...header.subarray(8)]).toEqual([8, 0, 0, 0, 0]);
  const raw = inflateSync(all[1]?.data ?? new Uint8Array(0));
  expect(raw.length).toBe((width + 1) * height);
  const pixels: number[][] = [];
  for (let y = 0; y < height; y += 1) {
    expect(raw[y * (width + 1)]).toBe(0);
    pixels.push([...raw.subarray(y * (width + 1) + 1, (y + 1) * (width + 1))]);
  }
  return { width, height, pixels };
}

describe('the PNG encoder', () => {
  it('matches the published CRC-32 and Adler-32 values', () => {
    const text = (s: string) => new TextEncoder().encode(s);
    expect(crc32(text('IEND'))).toBe(0xae426082);
    expect(crc32(text('123456789'))).toBe(0xcbf43926);
    expect(adler32(text('Wikipedia'))).toBe(0x11e60398);
  });

  it('writes a greyscale picture any reader inflates back pixel for pixel', () => {
    const pixels = new Uint8Array([0, 255, 128, 255, 0, 64]);
    expect(decode(encodeGreyPng(3, 2, pixels))).toEqual({
      width: 3,
      height: 2,
      pixels: [
        [0, 255, 128],
        [255, 0, 64],
      ],
    });
  });

  it('splits data longer than one stored block, and zlib reads it whole', () => {
    const data = new Uint8Array(200_000).map((_, i) => i % 251);
    expect(new Uint8Array(inflateSync(zlibStored(data)))).toEqual(data);
    expect(new Uint8Array(inflateSync(zlibStored(new Uint8Array(0))))).toEqual(new Uint8Array(0));
  });

  it('refuses a picture with no pixels or the wrong number of bytes', () => {
    expect(() => encodeGreyPng(0, 1, new Uint8Array(0))).toThrow();
    expect(() => encodeGreyPng(2, 2, new Uint8Array(3))).toThrow();
  });
});

describe('a signature drawn into the picture', () => {
  it('draws each stroke in black on white, scaled from the pad to the picture', () => {
    const strokes = [
      [
        { x: 0, y: 5 },
        { x: 20, y: 5 },
      ],
    ];
    const pixels = rasterize(strokes, { width: 40, height: 20 }, { width: 20, height: 10 }, 2);
    const row = (y: number) => [...pixels.subarray(y * 40, (y + 1) * 40)];
    // The line runs along y = 10 of the picture, the whole width; the corners stay white.
    expect(
      row(10)
        .slice(1, 39)
        .every((p) => p === 0),
    ).toBe(true);
    expect(row(0).every((p) => p === 255)).toBe(true);
    expect(row(19).every((p) => p === 255)).toBe(true);
  });

  it('knows whether anything was drawn, and keeps a full signature well under the 1 MB limit', () => {
    expect(hasInk([])).toBe(false);
    expect(hasInk([[]])).toBe(false);
    expect(hasInk([[{ x: 1, y: 1 }]])).toBe(true);
    const png = encodeGreyPng(
      SIGNATURE_SIZE.width,
      SIGNATURE_SIZE.height,
      rasterize([[{ x: 1, y: 1 }]], SIGNATURE_SIZE, SIGNATURE_SIZE),
    );
    expect(png.length).toBeLessThan(1024 * 1024);
    expect(decode(png).width).toBe(SIGNATURE_SIZE.width);
  });
});

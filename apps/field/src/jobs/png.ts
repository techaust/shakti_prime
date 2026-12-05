/**
 * F3: the customer's signature as a PNG with no package beyond the app's (docs/runs/phase4/
 * f3-field-jobs.md point 7). The strokes drawn on the pad are kept as points, drawn here into a
 * greyscale bitmap, and encoded as an 8-bit greyscale PNG whose image data is zlib with stored
 * (uncompressed) deflate blocks: valid for every PNG reader, and small enough for a signature
 * (`UPLOAD_LIMITS.signature`, 1 MB, holds 1,000 × 1,000 pixels with room to spare).
 */

/** A point of a stroke, in the pad's own pixels. */
export interface Point {
  x: number;
  y: number;
}

export type Stroke = readonly Point[];

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** CRC-32 (ISO 3309), as each PNG chunk carries it. */
export function crc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i += 1)
    c = (CRC_TABLE[(c ^ (bytes[i] ?? 0)) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Adler-32, as the zlib stream inside a PNG carries it. */
export function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (const byte of bytes) {
    a = (a + byte) % 65_521;
    b = (b + a) % 65_521;
  }
  return ((b << 16) | a) >>> 0;
}

/** The largest stored deflate block. */
const STORED_MAX = 65_535;

/** A zlib stream of `data` in stored deflate blocks. */
export function zlibStored(data: Uint8Array): Uint8Array {
  const blocks = Math.max(1, Math.ceil(data.length / STORED_MAX));
  const out = new Uint8Array(2 + blocks * 5 + data.length + 4);
  let o = 0;
  // CMF: deflate with a 32 K window; FLG: no dictionary, the check bits making CMF·FLG divisible by 31.
  out[o++] = 0x78;
  out[o++] = 0x01;
  for (let block = 0; block < blocks; block += 1) {
    const from = block * STORED_MAX;
    const length = Math.min(STORED_MAX, data.length - from);
    out[o++] = block === blocks - 1 ? 1 : 0;
    out[o++] = length & 0xff;
    out[o++] = (length >>> 8) & 0xff;
    out[o++] = ~length & 0xff;
    out[o++] = (~length >>> 8) & 0xff;
    out.set(data.subarray(from, from + length), o);
    o += length;
  }
  const check = adler32(data);
  out[o++] = (check >>> 24) & 0xff;
  out[o++] = (check >>> 16) & 0xff;
  out[o++] = (check >>> 8) & 0xff;
  out[o++] = check & 0xff;
  return out;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out, 4, 8 + data.length));
  return out;
}

const SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** An 8-bit greyscale PNG of `pixels` (one byte a pixel, row by row; 0 black, 255 white). */
export function encodeGreyPng(
  width: number,
  height: number,
  pixels: Uint8Array,
): Uint8Array<ArrayBuffer> {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error('a PNG has at least one pixel');
  }
  if (pixels.length !== width * height) throw new Error('one byte for each pixel');
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header[8] = 8; // bit depth
  header[9] = 0; // greyscale
  // compression, filter and interlace methods: 0
  const raw = new Uint8Array((width + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width + 1)] = 0; // filter: none
    raw.set(pixels.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  }
  const parts = [
    SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', zlibStored(raw)),
    chunk('IEND', new Uint8Array(0)),
  ];
  const out = new Uint8Array(new ArrayBuffer(parts.reduce((sum, p) => sum + p.length, 0)));
  let o = 0;
  for (const part of parts) {
    out.set(part, o);
    o += part.length;
  }
  return out;
}

/**
 * The strokes drawn into a white greyscale bitmap of `width` × `height`, each a line of
 * `thickness` pixels, the points scaled from the pad's size to the bitmap's.
 */
export function rasterize(
  strokes: readonly Stroke[],
  size: { width: number; height: number },
  pad: { width: number; height: number },
  thickness = 3,
): Uint8Array {
  const { width, height } = size;
  const pixels = new Uint8Array(width * height).fill(255);
  const sx = pad.width > 0 ? width / pad.width : 1;
  const sy = pad.height > 0 ? height / pad.height : 1;
  const r = Math.max(0.5, thickness / 2);
  const dot = (cx: number, cy: number) => {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y += 1) {
      if (y < 0 || y >= height) continue;
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x += 1) {
        if (x < 0 || x >= width) continue;
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) pixels[y * width + x] = 0;
      }
    }
  };
  for (const stroke of strokes) {
    const points = stroke.map((p) => ({ x: p.x * sx, y: p.y * sy }));
    const first = points[0];
    if (first === undefined) continue;
    dot(first.x, first.y);
    for (let i = 1; i < points.length; i += 1) {
      const a = points[i - 1];
      const b = points[i];
      if (a === undefined || b === undefined) continue;
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
      for (let s = 1; s <= steps; s += 1) {
        dot(a.x + ((b.x - a.x) * s) / steps, a.y + ((b.y - a.y) * s) / steps);
      }
    }
  }
  return pixels;
}

/** Whether anything was drawn: a stroke with at least one point. */
export function hasInk(strokes: readonly Stroke[]): boolean {
  return strokes.some((s) => s.length > 0);
}

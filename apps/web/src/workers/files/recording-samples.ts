/**
 * The smallest sounds and videos the tests read, built from the containers' own structure (no real
 * recording is ever committed): each reads as its type from its first byte to its last.
 */
const bytes = (...parts: (string | readonly number[] | Uint8Array)[]): Uint8Array =>
  Uint8Array.from(
    parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : [...p])),
  );
const u32 = (n: number): number[] => [24, 16, 8, 0].map((shift) => (n >>> shift) & 0xff);

/** One Ogg page of a body under 255 bytes; `kind` 2 opens the stream, 4 ends it. */
export function oggPage(kind: number, no: number, body: Uint8Array, serial = 7): Uint8Array {
  return bytes(
    'OggS',
    [0, kind],
    Array.from({ length: 8 }, () => 0),
    [serial, 0, 0, 0],
    [no, 0, 0, 0],
    [0, 0, 0, 0],
    [1, body.length],
    body,
  );
}

/** A voice note as WhatsApp sends one: an Ogg of one Opus stream. */
export const oggOpus = (): Uint8Array =>
  bytes(
    oggPage(2, 0, bytes('OpusHead', [1, 1, 0x38, 1, 0x80, 0xbb, 0, 0, 0, 0, 0])),
    oggPage(0, 1, bytes('OpusTags', [0, 0, 0, 0, 0, 0, 0, 0])),
    oggPage(4, 2, bytes([0xf8, 0xff, 0xfe])),
  );

/** Three frames of silence at the narrow band's lowest rate. */
export const amr = (): Uint8Array =>
  bytes(
    '#!AMR\n',
    ...Array.from({ length: 3 }, () => [0x04, ...Array.from({ length: 12 }, () => 0)]),
  );

const adts = [0xff, 0xf1, 0x60, 0x40, 0x01, 0x7f, 0xfc, 1, 2, 3, 4];
export const aac = (): Uint8Array => bytes(adts, adts, adts);

/** Two MPEG-2 Layer III frames of 144 bytes (32 kb/s, 16 kHz), after an ID3 tag with a name. */
const mp3Frame = [0xff, 0xf3, 0x48, 0xc4, ...Array.from({ length: 140 }, () => 0)];
export const mp3 = (): Uint8Array =>
  bytes('ID3', [3, 0, 0, 0, 0, 0, 10], 'TIT2Ramesh', mp3Frame, mp3Frame);

export const box = (type: string, ...body: Uint8Array[]): Uint8Array => {
  const inside = bytes(...body);
  return bytes(u32(inside.length + 8), type, inside);
};
export const track = (kind: string, ...more: Uint8Array[]): Uint8Array =>
  box('trak', box('mdia', box('hdlr', bytes(u32(0), u32(0), kind, u32(0)))), ...more);

/** An ISO media file of these tracks, with a place and a name where a phone writes them. */
export const isoMedia = (brands: string, kinds: readonly string[]): Uint8Array =>
  bytes(
    box('ftyp', bytes(brands.slice(0, 4), u32(0), brands)),
    box(
      'moov',
      box('mvhd', bytes(u32(0))),
      ...kinds.map((kind) => track(kind, box('udta', bytes('Ramesh')))),
      box('udta', box('\u00a9xyz', bytes('+26.9124+075.7873/'))),
    ),
    box('mdat', bytes([1, 2, 3, 4])),
  );
export const m4a = (): Uint8Array => isoMedia('M4A isom', ['soun']);
export const mp4 = (): Uint8Array => isoMedia('isommp42', ['vide', 'soun']);
export const threeGp = (): Uint8Array => isoMedia('3gp4isom', ['vide']);

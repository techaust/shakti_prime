import type { FileRejectReason, WhatsAppRecordingType } from '@shakti/contracts';
import { WHATSAPP_RECORDING_TYPES } from '@shakti/contracts';

/**
 * A voice note, an audio file or a video a customer sent on WhatsApp, checked to be what its type
 * says by reading its own structure, never the sender's claim (docs/07-security.md §8). It fails
 * closed: whatever does not read as the declared container from its first byte to its last is
 * refused, as is one the check itself cannot get through, so no page, archive or program is kept in
 * a recording's place, before it or after it. Nothing is decoded and no model reads it, so bytes
 * inside the sound or the picture themselves are not looked at: what is kept there is only ever
 * served under the type checked here, and the malware scan has read it first.
 *
 * What names a person or a place is taken out without moving the sound or the picture: the tag
 * before an MP3 or AAC, the comments of an Ogg, and the `udta`, `meta` and `uuid` boxes of an MP4 or
 * 3GP wherever they stand (a phone writes where a video was filmed there), with its spare space
 * (`free`, `skip`), blanked in place so no offset moves. A video with a track that is neither sound
 * nor picture is refused: some cameras write the place second by second in one, and its values lie
 * among the picture's.
 */
export type RecordingCheck =
  | { ok: true; sanitising: 'recording_checked'; bytes: Uint8Array }
  | { ok: false; reason: FileRejectReason };

export const isRecordingType = (type: string): type is WhatsAppRecordingType =>
  (WHATSAPP_RECORDING_TYPES as readonly string[]).includes(type);

const CHECKS: Record<WhatsAppRecordingType, (bytes: Uint8Array) => Uint8Array | undefined> = {
  'audio/ogg': oggOpus,
  'audio/amr': (b) => (isAmr(b) ? b : undefined),
  'audio/aac': (b) => framesOf(b, adtsFrame),
  'audio/mpeg': (b) => framesOf(b, mp3Frame),
  'audio/mp4': (b) => isoMedia(b, (m) => m.tracks.has('soun') && !m.tracks.has('vide')),
  'video/mp4': (b) => isoMedia(b, (m) => m.tracks.has('vide') && m.brands[0] !== 'qt  '),
  'video/3gpp': (b) =>
    isoMedia(b, (m) => m.tracks.has('vide') && m.brands.some((brand) => brand.startsWith('3g'))),
};

export function checkCustomerRecording(
  bytes: Uint8Array,
  contentType: WhatsAppRecordingType,
): RecordingCheck {
  let checked: Uint8Array | undefined;
  try {
    checked = CHECKS[contentType](bytes);
  } catch {
    // A file made to break the check is a file that does not read: refused once, never tried again.
    checked = undefined;
  }
  return checked === undefined
    ? { ok: false, reason: 'file_unreadable' }
    : { ok: true, sanitising: 'recording_checked', bytes: checked };
}

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const ascii = (b: Uint8Array, at: number, length: number): string =>
  String.fromCharCode(...b.subarray(at, at + length));

/** The checksum of an Ogg page, its own four bytes read as nought (RFC 3533 §6). */
const OGG_CRC = Uint32Array.from({ length: 256 }, (_, i) => {
  let r = i << 24;
  for (let bit = 0; bit < 8; bit += 1) r = (r << 1) ^ (r < 0 ? 0x04c11db7 : 0);
  return r >>> 0;
});
function oggChecksum(page: Uint8Array): number {
  let crc = 0;
  for (let i = 0; i < page.length; i += 1) {
    const byte = i >= 22 && i < 26 ? 0 : (page[i] ?? 0);
    crc = ((crc << 8) ^ (OGG_CRC[((crc >>> 24) ^ byte) & 0xff] ?? 0)) >>> 0;
  }
  return crc;
}

/**
 * An Ogg file of one Opus stream (a WhatsApp voice note), its pages end to end, or undefined. Its
 * second packet is its comments (who wrote it, with what, sometimes where), alone on its pages: the
 * packet is kept at its length and says nothing, and each page's checksum is written again.
 */
function oggOpus(b: Uint8Array): Uint8Array | undefined {
  const view = viewOf(b);
  const comments: { at: number; body: number; end: number }[] = [];
  let at = 0;
  let pages = 0;
  let serial: number | undefined;
  let tagsOpen = true;
  while (at < b.length) {
    if (at + 27 > b.length || ascii(b, at, 4) !== 'OggS' || b[at + 4] !== 0) return undefined;
    const stream = view.getUint32(at + 14, true);
    serial ??= stream;
    if (stream !== serial) return undefined;
    const lacing = b.subarray(at + 27, at + 27 + (b[at + 26] ?? 0));
    const body = at + 27 + (b[at + 26] ?? 0);
    if (body > b.length) return undefined;
    const end = body + lacing.reduce((sum, size) => sum + size, 0);
    if (end > b.length) return undefined;
    // The first page opens the stream with its head; its tags follow, on pages of their own.
    if (pages === 0) {
      if (((b[at + 5] ?? 0) & 2) === 0 || ascii(b, body, 8) !== 'OpusHead') return undefined;
    } else if (tagsOpen) {
      if (pages === 1 && ascii(b, body, 8) !== 'OpusTags') return undefined;
      // A size under 255 ends the packet, and nothing may follow it on its page.
      const last = lacing.findIndex((size) => size < 255);
      if (last !== -1 && last !== lacing.length - 1) return undefined;
      tagsOpen = last === -1;
      comments.push({ at, body, end });
    }
    pages += 1;
    at = end;
  }
  if (pages < 3 || tagsOpen) return undefined;

  const clean = b.slice();
  comments.forEach(({ at: start, body, end }, page) => {
    // `OpusTags`, then a writer of no name and a list of no comments; the rest is padding.
    clean.fill(0, page === 0 ? Math.min(body + 8, end) : body, end);
    if (clean.subarray(body, end).every((byte, i) => byte === b[body + i])) return;
    viewOf(clean).setUint32(start + 22, oggChecksum(clean.subarray(start, end)), true);
  });
  return clean;
}

/** The bytes after each AMR frame's header, by its type; a type AMR does not have is not listed. */
const AMR_NB = new Map(
  [12, 13, 15, 17, 19, 20, 26, 31, 5].map((size, type) => [type, size] as const),
).set(15, 0);
const AMR_WB = new Map(
  [17, 23, 32, 36, 40, 46, 50, 58, 60, 5].map((size, type) => [type, size] as const),
)
  .set(14, 0)
  .set(15, 0);

function isAmr(b: Uint8Array): boolean {
  const wide = ascii(b, 0, 9) === '#!AMR-WB\n';
  if (!wide && ascii(b, 0, 6) !== '#!AMR\n') return false;
  let at = wide ? 9 : 6;
  if (at >= b.length) return false;
  while (at < b.length) {
    const header = b[at] ?? 0;
    const size = (wide ? AMR_WB : AMR_NB).get((header >> 3) & 15);
    // The header's first and last two bits are always nought.
    if (size === undefined || (header & 0x83) !== 0) return false;
    at += 1 + size;
  }
  return at === b.length;
}

/** The size of the frame at `at`, or undefined when none starts there. */
type FrameAt = (b: Uint8Array, at: number) => number | undefined;

/** An ADTS frame of AAC: its sync word, its layer (always 0) and its own length. */
const adtsFrame: FrameAt = (b, at) => {
  const [a = 0, c = 0, d = 0, e = 0, f = 0, g = 0] = b.subarray(at, at + 6);
  if (a !== 0xff || (c & 0xf6) !== 0xf0 || ((d >> 2) & 15) > 12) return undefined;
  const size = ((e & 3) << 11) | (f << 3) | (g >> 5);
  return size > 7 ? size : undefined;
};

/** Kilobits a second of Layer III, by MPEG-1 and by MPEG-2 and 2.5. */
const MP3_RATES = {
  one: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  two: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const MP3_SAMPLES = [44_100, 48_000, 32_000];

/** An MPEG audio frame of Layer III, its size from its rate, samples and padding. */
const mp3Frame: FrameAt = (b, at) => {
  const [a = 0, c = 0, d = 0] = b.subarray(at, at + 3);
  if (a !== 0xff || (c & 0xe0) !== 0xe0 || ((c >> 1) & 3) !== 1) return undefined;
  const version = (c >> 3) & 3;
  const one = version === 3;
  const rate = (one ? MP3_RATES.one : MP3_RATES.two)[d >> 4];
  const samples = MP3_SAMPLES[(d >> 2) & 3];
  if (version === 1 || rate === undefined || rate === 0 || samples === undefined) return undefined;
  const hertz = samples / (one ? 1 : version === 2 ? 2 : 4);
  return Math.floor(((one ? 144_000 : 72_000) * rate) / hertz) + ((d >> 1) & 1);
};

/**
 * The frames alone, when the file is nothing but frames from the first byte after its ID3 tag to its
 * end: an ID3 tag or an older 128-byte one after them is left out, and only the last frame may be cut
 * short. At least two whole frames, so a chance sync word is no sound.
 */
function framesOf(b: Uint8Array, frameAt: FrameAt): Uint8Array | undefined {
  let start = 0;
  if (ascii(b, 0, 3) === 'ID3') {
    const size = [6, 7, 8, 9].reduce((sum, i) => (sum << 7) | ((b[i] ?? 0) & 0x7f), 0);
    start = 10 + size + (((b[5] ?? 0) & 0x10) === 0 ? 0 : 10);
    // Some writers pad the tag past the size it gives.
    while (start < b.length && b[start] === 0) start += 1;
  }
  const end = ascii(b, b.length - 128, 3) === 'TAG' ? b.length - 128 : b.length;
  let at = start;
  let whole = 0;
  while (at < end) {
    const size = frameAt(b, at);
    if (size === undefined) {
      // A last header the file ends inside is a cut frame, as is one whose body runs past the end.
      if (whole >= 2 && end - at < 7) break;
      return undefined;
    }
    if (at + size <= end) whole += 1;
    at += size;
  }
  return whole >= 2 ? b.slice(start, end) : undefined;
}

interface IsoMedia {
  brands: string[];
  /** The kinds of its tracks: `vide`, `soun`. */
  tracks: Set<string>;
}

interface Box {
  type: string;
  at: number;
  body: number;
  end: number;
}

/**
 * The most boxes read of one file, in all its levels. A real one of 16 MB, sent in pieces a second
 * long, has a few thousand; past this it is made to wear the check out.
 */
const MAX_BOXES = 20_000;
/** The most bytes of the first box, which names the file's brands: a real one has a dozen. */
const MAX_BRANDS_SIZE = 1024;

/** The boxes that hold others, in which one that names a person or a place may stand. */
const HOLDERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'mvex', 'moof', 'traf', 'mfra']);
/** The boxes that may say who, where or with what a video was made, and its spare space. */
const BLANKED = new Set(['udta', 'meta', 'uuid', 'free', 'skip']);

/** Reads boxes of `b`, all levels counted together; undefined when they do not fill their space. */
function boxReader(b: Uint8Array): (from: number, to: number) => Box[] | undefined {
  const view = viewOf(b);
  let left = MAX_BOXES;
  return (from, to) => {
    const boxes: Box[] = [];
    let at = from;
    while (at < to) {
      left -= 1;
      if (left < 0 || at + 8 > to) return undefined;
      const type = ascii(b, at + 4, 4);
      let size = view.getUint32(at);
      let body = at + 8;
      if (size === 1) {
        if (at + 16 > to) return undefined;
        size = Number(view.getBigUint64(at + 8));
        body = at + 16;
      } else if (size === 0) {
        size = to - at;
      }
      if (size < body - at || at + size > to || !/^[\x20-\x7e\xa9]{4}$/.test(type)) {
        return undefined;
      }
      boxes.push({ type, at, body, end: at + size });
      at += size;
    }
    return boxes;
  };
}

/** A sound's or a picture's track; one of any other kind may name a place, and is refused. */
const KINDS = new Set(['vide', 'soun']);

/**
 * An ISO media file (MP4, M4A, 3GP) that `fits`, with its personal boxes blanked, or undefined. The
 * whole file must be boxes, the first `ftyp`, with one `moov` that names its tracks and an `mdat`.
 */
function isoMedia(b: Uint8Array, fits: (media: IsoMedia) => boolean): Uint8Array | undefined {
  const boxesOf = boxReader(b);
  const top = boxesOf(0, b.length);
  const [ftyp] = top ?? [];
  if (top === undefined || ftyp?.type !== 'ftyp') return undefined;
  if (ftyp.end - ftyp.body < 8 || ftyp.end - ftyp.body > MAX_BRANDS_SIZE) return undefined;
  if (top.filter((box) => box.type === 'moov').length !== 1) return undefined;
  if (!top.some((box) => box.type === 'mdat')) return undefined;
  const brands = [ascii(b, ftyp.body, 4)];
  // After the major brand comes its version, then the brands the file is compatible with.
  for (let at = ftyp.body + 8; at + 4 <= ftyp.end; at += 4) brands.push(ascii(b, at, 4));

  const tracks = new Set<string>();
  const blanked: Box[] = [];
  let whole = true;
  /** Goes through the boxes given and those they hold; a track must say what kind it is. */
  const read = (boxes: Box[], inside: string): void => {
    for (const box of boxes) {
      if (BLANKED.has(box.type)) blanked.push(box);
      if (box.type === 'hdlr' && inside === 'mdia') {
        // Its version and flags, then a reserved word, then the track's kind.
        if (box.end - box.body < 12) whole = false;
        else tracks.add(ascii(b, box.body + 8, 4));
      }
      if (!HOLDERS.has(box.type)) continue;
      if (box.type === 'trak' && inside !== 'moov') whole = false;
      const held = boxesOf(box.body, box.end);
      if (held === undefined) {
        whole = false;
        return;
      }
      const needs = box.type === 'trak' ? 'mdia' : box.type === 'mdia' ? 'hdlr' : undefined;
      if (needs !== undefined && !held.some((part) => part.type === needs)) whole = false;
      read(held, box.type);
      if (!whole) return;
    }
  };
  read(top, '');
  if (!whole || [...tracks].some((kind) => !KINDS.has(kind)) || !fits({ brands, tracks })) {
    return undefined;
  }
  const clean = b.slice();
  for (const box of blanked) {
    // `free`: space a player skips.
    clean.set([0x66, 0x72, 0x65, 0x65], box.at + 4);
    clean.fill(0, box.body, box.end);
  }
  return clean;
}

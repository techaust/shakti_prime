import type { FileRejectReason, WhatsAppRecordingType } from '@shakti/contracts';
import { WHATSAPP_RECORDING_TYPES } from '@shakti/contracts';

/**
 * A voice note, an audio file or a video a customer sent on WhatsApp, checked to be what its type
 * says by reading its own structure, never the sender's claim (docs/07-security.md §8). It fails
 * closed: whatever does not read as the declared container from its first byte to its last is
 * refused, so no page, archive or program travels under a sound's or a video's name. Nothing is
 * decoded, and no model reads it.
 *
 * What names a person or a place is taken out where the container allows it without rewriting the
 * sound or the picture: the tag before an MP3 or AAC, and the `udta`, `meta` and `uuid` boxes of an
 * MP4 or 3GP (a phone writes where a video was filmed there), blanked in place so no offset moves.
 */
export type RecordingCheck =
  | { ok: true; sanitising: 'recording_checked'; bytes: Uint8Array }
  | { ok: false; reason: FileRejectReason };

export const isRecordingType = (type: string): type is WhatsAppRecordingType =>
  (WHATSAPP_RECORDING_TYPES as readonly string[]).includes(type);

const CHECKS: Record<WhatsAppRecordingType, (bytes: Uint8Array) => Uint8Array | undefined> = {
  'audio/ogg': (b) => (isOggOpus(b) ? b : undefined),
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
  const checked = CHECKS[contentType](bytes);
  return checked === undefined
    ? { ok: false, reason: 'file_unreadable' }
    : { ok: true, sanitising: 'recording_checked', bytes: checked };
}

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const ascii = (b: Uint8Array, at: number, length: number): string =>
  String.fromCharCode(...b.subarray(at, at + length));

/** An Ogg file of one Opus stream (a WhatsApp voice note): its pages, end to end. */
function isOggOpus(b: Uint8Array): boolean {
  let at = 0;
  let pages = 0;
  let serial: number | undefined;
  const view = viewOf(b);
  while (at < b.length) {
    if (at + 27 > b.length || ascii(b, at, 4) !== 'OggS' || b[at + 4] !== 0) return false;
    const stream = view.getUint32(at + 14, true);
    serial ??= stream;
    if (stream !== serial) return false;
    const segments = b[at + 26] ?? 0;
    const body = at + 27 + segments;
    if (body > b.length) return false;
    let size = 0;
    for (let i = 0; i < segments; i += 1) size += b[at + 27 + i] ?? 0;
    if (body + size > b.length) return false;
    // The first two pages open the stream: its head, then its tags.
    if (pages === 0 && (((b[at + 5] ?? 0) & 2) === 0 || ascii(b, body, 8) !== 'OpusHead')) {
      return false;
    }
    if (pages === 1 && ascii(b, body, 8) !== 'OpusTags') return false;
    pages += 1;
    at = body + size;
  }
  return pages >= 3;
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
  /** The kinds of its tracks (`vide`, `soun`, …). */
  tracks: Set<string>;
}

interface Box {
  type: string;
  at: number;
  body: number;
  end: number;
}

/** The boxes between two offsets, or undefined when they do not fill the space exactly. */
function boxesOf(b: Uint8Array, from: number, to: number): Box[] | undefined {
  const view = viewOf(b);
  const boxes: Box[] = [];
  let at = from;
  while (at < to) {
    if (at + 8 > to) return undefined;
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
    if (size < body - at || at + size > to || !/^[\x20-\x7e\xa9]{4}$/.test(type)) return undefined;
    boxes.push({ type, at, body, end: at + size });
    at += size;
  }
  return boxes;
}

/** The boxes that may say who, where or with what a video was made. */
const PERSONAL_BOXES = new Set(['udta', 'meta', 'uuid']);
/** The most boxes read inside the movie's own: a real one has a few tracks. */
const MAX_TRACKS = 32;

/**
 * An ISO media file (MP4, M4A, 3GP) that `fits`, with its personal boxes blanked, or undefined. The
 * whole file must be boxes, the first `ftyp`, with one `moov` that names its tracks and an `mdat`.
 */
function isoMedia(b: Uint8Array, fits: (media: IsoMedia) => boolean): Uint8Array | undefined {
  const top = boxesOf(b, 0, b.length);
  const [ftyp] = top ?? [];
  if (top === undefined || ftyp?.type !== 'ftyp' || ftyp.end - ftyp.body < 8) return undefined;
  const movies = top.filter((box) => box.type === 'moov');
  const [moov] = movies;
  if (moov === undefined || movies.length > 1 || !top.some((box) => box.type === 'mdat')) {
    return undefined;
  }
  const brands = [ascii(b, ftyp.body, 4)];
  // After the major brand comes its version, then the brands the file is compatible with.
  for (let at = ftyp.body + 8; at + 4 <= ftyp.end; at += 4) brands.push(ascii(b, at, 4));

  const inside = boxesOf(b, moov.body, moov.end);
  const traks = inside?.filter((box) => box.type === 'trak') ?? [];
  if (inside === undefined || traks.length === 0 || traks.length > MAX_TRACKS) return undefined;
  const tracks = new Set<string>();
  const personal = [...top, ...inside].filter((box) => PERSONAL_BOXES.has(box.type));
  for (const trak of traks) {
    const parts = boxesOf(b, trak.body, trak.end);
    const mdia = parts?.find((box) => box.type === 'mdia');
    const hdlr = mdia && boxesOf(b, mdia.body, mdia.end)?.find((box) => box.type === 'hdlr');
    if (parts === undefined || hdlr === undefined || hdlr.end - hdlr.body < 12) return undefined;
    // Its version and flags, then a reserved word, then the track's kind.
    tracks.add(ascii(b, hdlr.body + 8, 4));
    personal.push(...parts.filter((box) => PERSONAL_BOXES.has(box.type)));
  }
  if (!fits({ brands, tracks })) return undefined;
  if (personal.length === 0) return b;
  const clean = b.slice();
  for (const box of personal) {
    clean.set([0x66, 0x72, 0x65, 0x65], box.at + 4); // `free`: space a player skips.
    clean.fill(0, box.body, box.end);
  }
  return clean;
}

import { WHATSAPP_RECORDING_TYPES, type WhatsAppRecordingType } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { checkCustomerRecording, isRecordingType } from './recording-check';
import {
  aac,
  amr,
  box,
  isoMedia,
  m4a,
  media,
  movie,
  mp3,
  mp4,
  oggOpus,
  oggPage,
  opusTags,
  threeGp,
  track,
} from './recording-samples';

const SAMPLES: Record<WhatsAppRecordingType, () => Uint8Array> = {
  'audio/aac': aac,
  'audio/amr': amr,
  'audio/mpeg': mp3,
  'audio/mp4': m4a,
  'audio/ogg': oggOpus,
  'video/mp4': mp4,
  'video/3gpp': threeGp,
};
const text = (s: string) => new TextEncoder().encode(s);
const join = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap((p) => [...p]));
const shows = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);
const reads = (bytes: Uint8Array, type: WhatsAppRecordingType) =>
  checkCustomerRecording(bytes, type).ok;

describe('a customer’s voice note, sound or video (docs/07-security.md §8)', () => {
  it('takes each type WhatsApp sends when its own bytes are that type', () => {
    for (const type of WHATSAPP_RECORDING_TYPES) {
      expect([type, reads(SAMPLES[type](), type)]).toEqual([type, true]);
    }
    expect(isRecordingType('audio/wav')).toBe(false);
    expect(isRecordingType('image/webp')).toBe(false);
  });

  it('refuses a file under any type but its own', () => {
    for (const [is, sample] of Object.entries(SAMPLES)) {
      for (const says of WHATSAPP_RECORDING_TYPES) {
        // A 3GP is an MP4 of an older brand, and plays as one.
        if (is === says || (is === 'video/3gpp' && says === 'video/mp4')) continue;
        expect([is, says, reads(sample(), says)]).toEqual([is, says, false]);
      }
    }
  });

  it('refuses a page, an archive or nothing at all under a recording’s name', () => {
    const strange = [
      new Uint8Array(),
      text('<!doctype html><script>alert(1)</script>'),
      text('PK\u0003\u0004 an archive'),
      text('%PDF-1.7'),
      new Uint8Array(4096),
      new Uint8Array(4096).fill(0xff),
    ];
    for (const bytes of strange) {
      for (const type of WHATSAPP_RECORDING_TYPES) expect(reads(bytes, type)).toBe(false);
    }
  });

  it('refuses a recording with anything put after it or cut out of it', () => {
    for (const type of WHATSAPP_RECORDING_TYPES) {
      const sample = SAMPLES[type]();
      expect([type, reads(join(sample, text('<script>alert(1)</script>')), type)]).toEqual([
        type,
        false,
      ]);
    }
    for (const type of ['audio/ogg', 'video/mp4', 'audio/mp4', 'audio/amr'] as const) {
      expect(reads(SAMPLES[type]().slice(0, -2), type)).toBe(false);
    }
    // A stream the phone stopped writing ends inside its last frame.
    const long = join(aac(), aac());
    expect(reads(long.slice(0, -3), 'audio/aac')).toBe(true);
  });

  it('refuses an Ogg of another codec or of two streams', () => {
    const vorbis = join(
      oggPage(2, 0, text('\u0001vorbis')),
      oggPage(0, 1, text('OpusTags')),
      oggPage(4, 2, text('x')),
    );
    expect(reads(vorbis, 'audio/ogg')).toBe(false);
    expect(reads(join(oggOpus(), oggPage(2, 0, text('OpusHead'), 9)), 'audio/ogg')).toBe(false);
  });

  it('refuses a movie with no track, a QuickTime film, and a box larger than the file', () => {
    expect(reads(isoMedia('isom', []), 'video/mp4')).toBe(false);
    expect(reads(isoMedia('qt  ', ['vide']), 'video/mp4')).toBe(false);
    expect(reads(isoMedia('isom', ['vide']), 'video/3gpp')).toBe(false);
    const two = join(isoMedia('isom', ['vide']), box('moov', track('vide')));
    expect(reads(two, 'video/mp4')).toBe(false);
    const huge = mp4();
    huge.set([0x7f, 0xff, 0xff, 0xff], 0);
    expect(reads(huge, 'video/mp4')).toBe(false);
  });

  it('takes out the names and places a phone writes, moving nothing in a video', () => {
    const sent = mp4();
    expect(new TextDecoder('latin1').decode(sent)).toContain('+26.9124');
    const video = checkCustomerRecording(sent, 'video/mp4');
    const sound = checkCustomerRecording(mp3(), 'audio/mpeg');
    if (!video.ok || !sound.ok) throw new Error('refused');
    const shown = new TextDecoder('latin1').decode(join(video.bytes, sound.bytes));
    for (const gone of ['26.9124', 'Ramesh', 'udta', 'ID3']) expect(shown).not.toContain(gone);
    expect(video.bytes.length).toBe(sent.length);
    // Read again, as a second delivery reads the copy it stored.
    expect(reads(video.bytes, 'video/mp4')).toBe(true);
    expect(reads(sound.bytes, 'audio/mpeg')).toBe(true);
    // The bytes given are left as they were.
    expect(new TextDecoder('latin1').decode(sent)).toContain('+26.9124');
  });

  it('takes the comments out of a voice note, on one page or many, and leaves the sound', () => {
    const place = 'LOCATION=+26.9124+075.7873/';
    const packet = opusTags('Phone', 'ARTIST=Ramesh', `NOTE=${'x'.repeat(230)}`, place);
    expect(packet.length).toBeGreaterThan(255);
    for (const pages of [
      [opusTags('Phone', 'ARTIST=Ramesh', place)],
      [packet.slice(0, 255), packet.slice(255)],
    ]) {
      const sent = oggOpus(...pages);
      const checked = checkCustomerRecording(sent, 'audio/ogg');
      if (!checked.ok) throw new Error('refused');
      for (const gone of ['Ramesh', '26.9124', 'Phone', 'xxx']) {
        expect(shows(checked.bytes)).not.toContain(gone);
      }
      // Nothing moved: the sound's own page is the last one, byte for byte.
      expect(checked.bytes.length).toBe(sent.length);
      expect(checked.bytes.slice(-31)).toEqual(sent.slice(-31));
      // Read again, it is the same file.
      const again = checkCustomerRecording(checked.bytes, 'audio/ogg');
      expect(again.ok && again.bytes).toEqual(checked.bytes);
    }
    // Comments that never end are no voice note.
    const open = join(oggOpus().slice(0, 47), oggPage(0, 1, packet.slice(0, 255)));
    expect(reads(join(open, oggPage(1, 2, packet.slice(0, 255))), 'audio/ogg')).toBe(false);
  });

  it('takes out names and places wherever they stand in a video, and its spare space', () => {
    const place = box('udta', box('\u00a9xyz', text('+26.9124+075.7873/')));
    const archive = box('free', text('PK\u0003\u0004 an archive'));
    const sent = join(
      movie(
        'isommp42',
        box('trak', media('vide', place, box('minf', place, box('stbl', place)))),
        box('trak', media('soun', box('meta', text('Ramesh')))),
      ),
      box('skip', text('Ramesh')),
      archive,
    );
    const checked = checkCustomerRecording(sent, 'video/mp4');
    if (!checked.ok) throw new Error('refused');
    expect(checked.bytes.length).toBe(sent.length);
    for (const gone of ['26.9124', 'Ramesh', 'PK', 'udta', 'meta']) {
      expect(shows(checked.bytes)).not.toContain(gone);
    }
  });

  it('refuses a video with a track that is neither sound nor picture', () => {
    for (const kind of ['meta', 'text', 'hint']) {
      expect([kind, reads(isoMedia('isommp42', ['vide', 'soun', kind]), 'video/mp4')]).toEqual([
        kind,
        false,
      ]);
    }
    expect(reads(isoMedia('M4A isom', ['soun', 'text']), 'audio/mp4')).toBe(false);
    // A track that does not say its kind, and one outside the movie.
    expect(reads(movie('isom', track('vide'), box('trak', box('mdia'))), 'video/mp4')).toBe(false);
    expect(reads(movie('isom', track('vide'), box('trak')), 'video/mp4')).toBe(false);
    expect(reads(join(mp4(), track('soun')), 'video/mp4')).toBe(false);
  });

  it('refuses, and never throws at, a file made of a great many boxes', () => {
    const refused = { ok: false, reason: 'file_unreadable' };
    const many = (type: string, n: number) => {
      const one = box(type);
      const all = new Uint8Array(one.length * n);
      for (let i = 0; i < n; i += 1) all.set(one, i * one.length);
      return all;
    };
    // The review's file: 130,000 empty boxes in a track, about a megabyte.
    const wide = movie('isommp42', track('vide', many('udta', 130_000)));
    expect(wide.length).toBeGreaterThan(1_040_000);
    expect(checkCustomerRecording(wide, 'video/mp4')).toEqual(refused);
    expect(checkCustomerRecording(join(mp4(), many('free', 130_000)), 'video/mp4')).toEqual(
      refused,
    );
    // Boxes one inside another are read to the innermost.
    let deep: Uint8Array = box('minf');
    for (let i = 0; i < 1500; i += 1) deep = box('minf', deep);
    expect(checkCustomerRecording(movie('isom', track('vide', deep)), 'video/mp4').ok).toBe(true);
    // A first box that names brands without end.
    const brands = join(box('ftyp', text('isom'.repeat(1000))), mp4().slice(24));
    expect(checkCustomerRecording(brands, 'video/mp4')).toEqual(refused);
    // Real ones in pieces have some thousands.
    expect(reads(join(mp4(), many('free', 5_000)), 'video/mp4')).toBe(true);
  });

  it('refuses a file the check cannot get through rather than failing its delivery', () => {
    const broken = new Proxy(mp4(), {
      get: (target, key) => {
        if (key === 'subarray') throw new RangeError('Maximum call stack size exceeded');
        const value: unknown = Reflect.get(target, key, target);
        return typeof value === 'function' ? (value.bind(target) as unknown) : value;
      },
    });
    expect(checkCustomerRecording(broken, 'video/mp4')).toEqual({
      ok: false,
      reason: 'file_unreadable',
    });
  });
});

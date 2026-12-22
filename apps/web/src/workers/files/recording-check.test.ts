import { WHATSAPP_RECORDING_TYPES, type WhatsAppRecordingType } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { checkCustomerRecording, isRecordingType } from './recording-check';
import {
  aac,
  amr,
  box,
  isoMedia,
  m4a,
  mp3,
  mp4,
  oggOpus,
  oggPage,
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
});

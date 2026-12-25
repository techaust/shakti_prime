import { describe, expect, it } from 'vitest';
import { quoteBand, quoteEvents } from './quote-record';

const quote = {
  state: 'draft',
  createdAt: '2026-12-01T05:00:00.000Z',
  sentAt: null,
  stateChangedAt: '2026-12-05T05:00:00.000Z',
  validUntil: '2026-12-16T18:29:59.000Z',
  withdrawnForId: null,
} as const;

describe('what happened to a quote', () => {
  it('is the newest first, from the quote’s own times alone', () => {
    const what = (over: object) => quoteEvents({ ...quote, ...over }).map((e) => e.what);
    expect(what({})).toEqual(['made']);
    expect(what({ state: 'sent', sentAt: quote.stateChangedAt })).toEqual(['sent', 'made']);
    // Sent before the time was kept: the state alone says it.
    expect(what({ state: 'sent' })).toEqual(['made']);
    expect(what({ state: 'accepted', sentAt: quote.createdAt })).toEqual([
      'accepted',
      'sent',
      'made',
    ]);
    expect(what({ state: 'superseded' })).toEqual(['superseded', 'made']);
    expect(what({ state: 'withdrawn' })).toEqual(['withdrawn', 'made']);
    expect(what({ state: 'withdrawn', withdrawnForId: 'x' })).toEqual(['withdrawnFor', 'made']);
    expect(quoteEvents({ ...quote, state: 'expired' })[0]).toEqual({
      what: 'ranOut',
      at: quote.validUntil,
    });
  });
});

describe('what a quote waits for', () => {
  it('is its document, then the person who sends it, then the customer', () => {
    const band = (over: object, late = false) =>
      quoteBand({ state: 'draft', pdfFileId: null, canSend: false, ...over }, late);
    expect(band({})).toBe('preparing');
    expect(band({}, true)).toBe('late');
    expect(band({ pdfFileId: 'f', canSend: true })).toBe('send');
    expect(band({ pdfFileId: 'f' })).toBe('notSent');
    expect(band({ state: 'sent' })).toBe('answer');
    expect(band({ state: 'expired' })).toBe('ranOut');
    for (const state of ['accepted', 'superseded', 'withdrawn']) {
      expect(band({ state })).toBeUndefined();
    }
  });
});

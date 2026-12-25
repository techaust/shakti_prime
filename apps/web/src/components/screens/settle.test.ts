import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '../../actions/result';
import en from '../../../messages/en.json';
import { isShortError } from '../../i18n/short-errors';
import { SITE_CLOSED } from '../../site-shut';
import { answerLost, mayBeSaved, settle } from './settle';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('settle', () => {
  it('passes a successful answer through', async () => {
    const answer: ActionResult<number> = { ok: true, data: 7 };
    await expect(settle(() => Promise.resolve(answer))).resolves.toEqual(answer);
  });

  it('passes a refusal through with its reference and field', async () => {
    const answer: ActionResult<number> = {
      ok: false,
      error: 'validation_failed',
      field: 'contact.phone',
    };
    await expect(settle(() => Promise.resolve(answer))).resolves.toEqual(answer);
  });

  it('answers that the connection was lost when the call itself never got through', async () => {
    await expect(
      settle<number>(() => Promise.reject(new TypeError('Failed to fetch'))),
    ).resolves.toEqual({ ok: false, error: 'connection_lost' });
    vi.stubGlobal('navigator', { onLine: false });
    await expect(settle<number>(() => Promise.reject(new Error('closed')))).resolves.toEqual({
      ok: false,
      error: 'connection_lost',
    });
  });

  it('says that the site is closed when that is why the call failed, with a sentence every page has', async () => {
    const answer = await settle<number>(() => Promise.reject(new Error(SITE_CLOSED)));
    expect(answer).toEqual({ ok: false, error: 'site_closed_save' });
    expect(en.errors.site_closed_save).toBe(
      'The site is closed for a short while. What you typed is still here. Try again in a few minutes.',
    );
    // The file of sentences is shut with the site.
    expect(isShortError('site_closed_save')).toBe(true);
    // No route ran, so nothing was saved.
    expect([answerLost, mayBeSaved].map((ask) => ask({ error: 'site_closed_save' }))).toEqual([
      false,
      false,
    ]);
  });

  it('answers the internal sentence when the call throws before it starts', async () => {
    await expect(
      settle<number>(() => {
        throw new Error('the action was not found on the server');
      }),
    ).resolves.toEqual({ ok: false, error: 'internal' });
  });
});

describe('an answer that got lost', () => {
  it('is told from a refusal, since the change may have been saved', () => {
    expect(answerLost({ error: 'connection_lost' })).toBe(true);
    expect(answerLost({ error: 'internal' })).toBe(true);
    expect(answerLost({ error: 'internal', reference: 'ABC123' })).toBe(false);
    expect(answerLost({ error: 'quote_expired' })).toBe(false);
    expect(
      ['connection_lost', 'internal', 'quote_expired'].map((error) => mayBeSaved({ error })),
    ).toEqual([true, true, false]);
  });
});

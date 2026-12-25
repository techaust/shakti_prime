import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '../../actions/result';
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

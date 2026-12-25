import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '../../actions/result';
import { stubBrowser } from './mount-hook';
import { answerLost, mayBeSaved, settle } from './settle';
import { coverPage, LOOK, showPage } from './this-page';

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

describe('settle, on the page of one person', () => {
  const page = async (run: () => Promise<void>) => {
    const { document } = stubBrowser();
    let told = 0;
    window.addEventListener(LOOK, () => {
      told += 1;
    });
    showPage({ person: 'asha', companies: [1] });
    try {
      await run();
      return { told, covered: document.documentElement.hasAttribute('data-covered') };
    } finally {
      coverPage(false);
      showPage(undefined);
    }
  };
  const read = (person?: string): ActionResult<string> => ({
    ok: true,
    data: 'a lead',
    ...(person === undefined ? {} : { person }),
  });

  it('hands on what was answered for that person, and for nobody named', async () => {
    const seen = await page(async () => {
      for (const answer of [read('asha'), read()]) {
        await expect(settle(() => Promise.resolve(answer))).resolves.toEqual(answer);
      }
    });
    expect(seen).toEqual({ told: 0, covered: false });
  });

  it('drops what was answered for somebody else, a refusal too, and covers the page', async () => {
    const refused: ActionResult<string> = { ok: false, error: 'not_found', person: 'birju' };
    for (const answer of [read('birju'), refused]) {
      const seen = await page(async () => {
        await expect(settle(() => Promise.resolve(answer))).resolves.toEqual({
          ok: false,
          error: 'person_changed',
        });
      });
      expect(seen).toEqual({ told: 1, covered: true });
    }
  });

  it('leaves the way to sign-in as it is while the page is not covered', async () => {
    const signedOut: ActionResult<string> = { ok: false, error: 'unauthorized' };
    await page(async () => {
      await expect(settle(() => Promise.resolve(signedOut))).resolves.toEqual(signedOut);
      // Covered while the call was on its way.
      const late = () => {
        coverPage(true);
        return Promise.resolve(signedOut);
      };
      await expect(settle(late)).resolves.toEqual({ ok: false, error: 'person_changed' });
    });
  });

  it('sends nothing from under the cover', async () => {
    await page(async () => {
      coverPage(true);
      const call = vi.fn(() => Promise.resolve(read('asha')));
      await expect(settle(call)).resolves.toEqual({ ok: false, error: 'person_changed' });
      expect(call).not.toHaveBeenCalled();
    });
  });
});

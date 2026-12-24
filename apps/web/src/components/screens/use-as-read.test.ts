import type { AsReadChange } from '@shakti/contracts';
import type * as NextIntl from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { mountHook } from './mount-hook';
import { useAsRead } from './use-as-read';
import type { CommandFailure } from './use-command';

// The mounted part draws nothing, so the words come from the catalogue without a provider.
vi.mock('next-intl', async (original) => {
  const real = await original<typeof NextIntl>();
  return {
    ...real,
    useTranslations: (namespace: 'common') =>
      real.createTranslator({ locale: 'en', messages: en, namespace }),
  };
});
afterEach(() => {
  vi.unstubAllGlobals();
});

interface Order {
  pumps: string;
  place: string | null;
}
const page: Order = { pumps: '10', place: null };
const words = {
  pumps: { label: 'Pumps', show: (n: string) => `${n} pumps` },
  place: { label: 'Goes to', show: (place: string | null) => place },
};
const refusal = (attempt: number, change: Partial<AsReadChange> = {}): CommandFailure => ({
  error: 'changed_since_read',
  attempt,
  asRead: {
    changed: ['pumps'],
    by: { kind: 'person', name: 'Meera' },
    at: '2026-12-24T11:20:00.000Z',
    now: { pumps: '60', place: null },
    ...change,
  },
});

const mount = (first: { page: Order; failure?: CommandFailure }) =>
  mountHook(
    (props: { page: Order; failure?: CommandFailure }) => useAsRead(props.page, props.failure),
    first,
  );

describe('useAsRead', () => {
  it('sends what the page shows, and has nothing to say before a refusal', async () => {
    const order = await mount({ page });
    expect(order.current().seen).toEqual(page);
    expect(order.current().changed(words)).toBeUndefined();
    await order.render({ page, failure: { error: 'forbidden', attempt: 1 } });
    expect(order.current().changed(words)).toBeUndefined();
    await order.leave();
  });

  it('says who, when and what, and sends that the next time', async () => {
    const order = await mount({ page });
    await order.render({ page, failure: refusal(1) });
    expect(order.current().seen).toEqual({ pumps: '60', place: null });
    expect(order.current().changed(words)).toEqual({
      attempt: 1,
      title: 'This changed while it was open on your screen',
      detail:
        'Last changed 24-12-2026 16:50 by Meera. Nothing was saved. Read what is new, then press the button again if it is still right.',
      wasLabel: 'When you opened it',
      nowLabel: 'Now',
      facts: [{ id: 'pumps', label: 'Pumps', values: { was: '10 pumps', now: '60 pumps' } }],
    });

    // Refused again: it is held against what the last answer said, not the first page.
    const place = { changed: ['place'], now: { pumps: '60', place: 'Chomu' } };
    await order.render({ page, failure: refusal(2, place) });
    expect(order.current().seen).toEqual({ pumps: '60', place: 'Chomu' });
    expect(order.current().changed(words)?.facts).toEqual([
      { id: 'place', label: 'Goes to', values: { was: 'Not set', now: 'Chomu' } },
    ]);

    // A lost answer after it does not bring the old facts back.
    await order.render({ page, failure: { error: 'connection_lost', attempt: 3 } });
    expect(order.current().seen).toEqual({ pumps: '60', place: 'Chomu' });
    expect(order.current().changed(words)).toBeUndefined();
    await order.leave();
  });

  it('goes by the page again once that is read anew', async () => {
    const order = await mount({ page, failure: refusal(1) });
    const fresh = { pumps: '70', place: 'Bassi' };
    await order.render({ page: fresh, failure: refusal(1) });
    expect(order.current().seen).toEqual(fresh);
    await order.leave();
  });

  it.each([
    [{ by: { kind: 'self' } as const }, 'Last changed 24-12-2026 16:50 by you, in another window.'],
    [{ by: { kind: 'assistant' } as const }, 'Last changed 24-12-2026 16:50 by an assistant.'],
    [{ by: { kind: 'system' } as const }, 'Last changed 24-12-2026 16:50 by Shakti Prime.'],
    [{ by: null }, 'Last changed 24-12-2026 16:50.'],
    [{ at: null }, 'Last changed by Meera.'],
    [{ by: null, at: null }, 'Nothing was saved.'],
  ])('says it in plain words: %o', async (change, sentence) => {
    const order = await mount({ page, failure: refusal(1, change) });
    expect(order.current().changed(words)?.detail).toMatch(
      new RegExp(`^${sentence.replaceAll('.', '\\.')}`),
    );
    await order.leave();
  });

  it('names a fact without its values, and is silent on one the page has no words for', async () => {
    const failure = refusal(1, {
      changed: ['pumps', 'constructor'],
      now: { constructor: 'x', pumps: '6' },
    });
    const order = await mount({ page, failure });
    const facts = order.current().changed({ ...words, pumps: { label: 'Pumps' } })?.facts;
    expect(facts).toEqual([{ id: 'pumps', label: 'Pumps' }]);
    await order.leave();
  });
});

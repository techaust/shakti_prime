import type { AsReadChange } from '@shakti/contracts';
import type { ChangedFactsProps } from '@shakti/ui/changed-facts';
import type * as NextIntl from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { mountHook } from './mount-hook';
import { useAsRead, type AsReadWords } from './use-as-read';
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

interface Props {
  page: Order;
  failure?: CommandFailure | undefined;
  words?: AsReadWords<Order>;
}
const mount = (first: Props, openAgain?: () => void) =>
  mountHook(
    (props: Props) => useAsRead(props.page, props.failure, props.words ?? words, openAgain),
    first,
  );
/** The value the notice says a fact has now. */
const nowOf = (props: ChangedFactsProps | undefined) =>
  props?.facts.map(({ id, values }) => [id, values?.now]);

describe('useAsRead', () => {
  it('sends what the page shows, and has nothing to say before a refusal', async () => {
    const order = await mount({ page });
    expect(order.current().seen).toEqual(page);
    expect(order.current().changed).toBeUndefined();
    const forbidden = { error: 'forbidden', attempt: 1 };
    await order.render({ page, failure: forbidden });
    expect(order.current()).toEqual({ seen: page, changed: undefined, otherFailure: forbidden });
    await order.leave();
  });

  it('says who, when and what, and sends that the next time', async () => {
    const order = await mount({ page });
    await order.render({ page, failure: refusal(1) });
    expect(order.current().seen).toEqual({ pumps: '60', place: null });
    expect(order.current().otherFailure).toBeUndefined();
    expect(order.current().changed).toEqual({
      attempt: 1,
      title: 'This changed while it was open on your screen',
      detail:
        'Last changed 24-12-2026 16:50 by Meera. Nothing was saved. Read what is new, then press the button again if it is still right.',
      wasLabel: 'What you read',
      nowLabel: 'Now',
      facts: [{ id: 'pumps', label: 'Pumps', values: { was: '10 pumps', now: '60 pumps' } }],
    });

    // Refused again: it is held against what the last answer said, not the first page.
    const place = { changed: ['place'], now: { pumps: '60', place: 'Chomu' } };
    await order.render({ page, failure: refusal(2, place) });
    expect(order.current().seen).toEqual({ pumps: '60', place: 'Chomu' });
    expect(order.current().changed?.facts).toEqual([
      { id: 'place', label: 'Goes to', values: { was: 'Not set', now: 'Chomu' } },
    ]);

    // A fact that changed twice is told from what was read last, not from the opening.
    const more = { pumps: '80', place: 'Chomu' };
    await order.render({ page, failure: refusal(3, { now: more }) });
    expect(order.current().changed?.facts).toEqual([
      { id: 'pumps', label: 'Pumps', values: { was: '60 pumps', now: '80 pumps' } },
    ]);
    await order.leave();
  });

  it('says in its own words that a fact changed where both values read alike', async () => {
    const minutes = { label: 'Sent', show: () => '24-12-2026 16:50', alike: 'Sent again' };
    const order = await mount({ page, words: { ...words, pumps: minutes } });
    await order.render({ page, words: { ...words, pumps: minutes }, failure: refusal(1) });
    expect(order.current().changed?.facts[0]?.values).toEqual({
      was: '24-12-2026 16:50',
      now: 'Sent again',
    });
    const said = { ...words, pumps: { ...words.pumps, alike: 'Sent again' } };
    await order.render({ page, words: said, failure: refusal(1) });
    expect(nowOf(order.current().changed)).toEqual([['pumps', '60 pumps']]);
    await order.leave();
  });

  it('keeps showing what it sends when a later press fails for another reason', async () => {
    const order = await mount({ page });
    await order.render({ page, failure: refusal(1) });
    const lost = { error: 'connection_lost', attempt: 2 };
    await order.render({ page, failure: lost });
    expect(order.current().seen.pumps).toBe('60');
    expect(nowOf(order.current().changed)).toEqual([['pumps', '60 pumps']]);
    expect(order.current().otherFailure).toBe(lost);

    // The press passes, and a new question goes by the page again.
    await order.render({ page });
    expect(order.current()).toEqual({ seen: page, changed: undefined, otherFailure: undefined });
    await order.leave();
  });

  it('goes by the page once that is read anew, and says nothing of the figure before', async () => {
    const order = await mount({ page, failure: refusal(1) });
    const fresh = { pumps: '70', place: 'Bassi' };
    for (const failure of [refusal(1), { error: 'connection_lost', attempt: 2 }]) {
      await order.render({ page: fresh, failure });
      expect(order.current()).toMatchObject({ seen: fresh, changed: undefined });
    }
    await order.render({ page: fresh, failure: refusal(3, { now: { pumps: '90' } }) });
    expect(order.current().changed?.facts[0]?.values).toEqual({ was: '70 pumps', now: '90 pumps' });
    await order.leave();
  });

  it('never agrees to a fact it can only name, and asks to open the page again', async () => {
    const named = { ...words, pumps: { label: 'Pumps' } };
    const both = { changed: ['pumps', 'place'], now: { pumps: '60', place: 'Chomu' } };
    const opened = vi.fn();
    const order = await mount({ page, words: named, failure: refusal(1, both) }, opened);
    // Press after press: the place was shown and is agreed to, the pumps stay as they were read.
    for (const attempt of [2, 3]) {
      expect(order.current().seen).toEqual({ pumps: '10', place: 'Chomu' });
      await order.render({ page, words: named, failure: refusal(attempt) });
      const { changed } = order.current();
      expect(changed?.facts).toEqual([{ id: 'pumps', label: 'Pumps' }]);
      expect(changed?.detail).toBe(
        'Last changed 24-12-2026 16:50 by Meera. Nothing was saved. Open this page again to read what is new, then decide.',
      );
    }
    order.current().changed?.openAgain?.onPress();
    expect(opened).toHaveBeenCalledOnce();
    expect(order.current().changed?.openAgain?.label).toBe('Open this page again');
    await order.leave();
  });

  it('never calls the old value the one now, where a fact can be shown only later', async () => {
    const named = { ...words, pumps: { label: 'Pumps' } };
    const order = await mount({ page, words: named, failure: refusal(1) });
    await order.render({ page, words, failure: { error: 'connection_lost', attempt: 2 } });
    expect(order.current().seen).toEqual(page);
    expect(order.current().changed?.facts).toEqual([{ id: 'pumps', label: 'Pumps' }]);
    expect(order.current().changed?.openAgain).toBeDefined();
    await order.leave();
  });

  it('opens the page again by loading it, where the form has no way of its own', async () => {
    const order = await mount({ page, words: { ...words, pumps: { label: 'Pumps' } } });
    const load = vi.fn();
    Object.assign(window.location, { reload: load });
    await order.render({
      page,
      words: { ...words, pumps: { label: 'Pumps' } },
      failure: refusal(1),
    });
    order.current().changed?.openAgain?.onPress();
    expect(load).toHaveBeenCalledOnce();
    await order.leave();
  });

  it.each([
    [{ by: { kind: 'self' } as const }, 'Last changed 24-12-2026 16:50 by you.'],
    [{ by: { kind: 'assistant' } as const }, 'Last changed 24-12-2026 16:50 by an assistant.'],
    [{ by: { kind: 'system' } as const }, 'Last changed 24-12-2026 16:50 by Shakti Prime.'],
    [{ by: null }, 'Last changed 24-12-2026 16:50.'],
    [{ at: null }, 'Last changed by Meera.'],
    [{ by: null, at: null }, 'Nothing was saved.'],
  ])('says it in plain words: %o', async (change, sentence) => {
    const order = await mount({ page, failure: refusal(1, change) });
    expect(order.current().changed?.detail).toMatch(
      new RegExp(`^${sentence.replaceAll('.', '\\.')}`),
    );
    await order.leave();
  });

  it('sends the old fact, and asks to read again, where the page has no words for it', async () => {
    const failure = refusal(1, {
      changed: ['pumps', 'constructor'],
      now: { constructor: 'x', pumps: '6' },
    });
    const order = await mount({ page, failure });
    expect(order.current().seen).toEqual({ pumps: '6', place: null });
    expect(order.current().changed?.facts.map((f) => f.id)).toEqual(['pumps']);
    expect(order.current().changed?.openAgain).toBeDefined();
    await order.leave();
  });
});

import { describe, expect, it, vi } from 'vitest';
import { createErrorWords, ERROR_WORDS_WAIT_MS, type Sentences } from './error-words';

const FILE = '/error-words/one.json';
const WORDS: Sentences = { quote_expired: 'This quote has expired.' };

/** The rules with a request and a clock the test answers when it chooses. */
function words() {
  const asked: { href: string; answer: (a: Sentences | 'missing') => void; fail: () => void }[] =
    [];
  const timers = new Set<() => void>();
  const store = createErrorWords(
    (href) =>
      new Promise((resolve, reject) => {
        asked.push({
          href,
          answer: resolve,
          fail: () => {
            reject(new TypeError('Failed to fetch'));
          },
        });
      }),
    (ms, then) => {
      expect(ms).toBe(ERROR_WORDS_WAIT_MS);
      timers.add(then);
      return () => {
        timers.delete(then);
      };
    },
  );
  store.name(FILE);
  return {
    store,
    asked,
    /** The longest a failure waits has gone by. */
    timeIsUp: () => {
      for (const then of [...timers]) then();
      timers.clear();
    },
    waitingClocks: () => timers.size,
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Whether a promise has settled by now. */
async function settledYet(promise: Promise<void>): Promise<boolean> {
  let done = false;
  void promise.then(() => {
    done = true;
  });
  await flush();
  return done;
}

describe('the file of error sentences in the browser', () => {
  it('is asked for once, however many ask, and kept', async () => {
    const { store, asked, waitingClocks } = words();
    const quiet = store.ask();
    const [first, second] = [store.ready('quote_expired'), store.ready('quote_gone')];
    expect(asked.map((a) => a.href)).toEqual([FILE]);
    asked[0]?.answer(WORDS);
    await Promise.all([quiet, first, second]);
    expect(store.view()).toEqual({ step: 'ready', sentences: WORDS });
    await store.ready('quote_expired');
    await store.ask();
    expect(asked).toHaveLength(1);
    expect(waitingClocks()).toBe(0);
  });

  it('is waited for by a failure that comes first, and by one with its own sentence never', async () => {
    const { store, asked } = words();
    expect(await settledYet(store.ready('connection_lost'))).toBe(true);
    expect(asked).toHaveLength(0);
    const waiting = store.ready('quote_expired');
    expect(await settledYet(waiting)).toBe(false);
    asked[0]?.answer(WORDS);
    expect(await settledYet(waiting)).toBe(true);
  });

  it('holds up no failure for longer than the limit, and only the first', async () => {
    const { store, asked, timeIsUp } = words();
    const waiting = store.ready('quote_expired');
    timeIsUp();
    expect(await settledYet(waiting)).toBe(true);
    expect(store.view().step).toBe('gone');
    // The file is still on its way: the next failure is said at once, and asks for nothing more.
    expect(await settledYet(store.ready('quote_expired'))).toBe(true);
    expect(asked).toHaveLength(1);
    asked[0]?.answer(WORDS);
    await flush();
    expect(store.view().step).toBe('ready');
  });

  it('is asked for again at the next failure when there was no signal', async () => {
    const { store, asked } = words();
    const waiting = store.ready('quote_expired');
    asked[0]?.fail();
    await waiting;
    expect(store.view().step).toBe('gone');
    const again = store.ready('quote_expired');
    asked[1]?.answer(WORDS);
    await again;
    expect(store.view().step).toBe('ready');
  });

  it('is not asked for again once its version is gone from the server', async () => {
    const { store, asked } = words();
    const waiting = store.ready('quote_expired');
    asked[0]?.answer('missing');
    await waiting;
    expect(store.view().step).toBe('gone');
    expect(await settledYet(store.ready('quote_expired'))).toBe(true);
    await store.ask();
    expect(asked).toHaveLength(1);
  });

  it('starts afresh for another version, whose page an older answer never reaches', async () => {
    const { store, asked } = words();
    void store.ask();
    store.name('/error-words/two.json');
    void store.ask();
    asked[0]?.answer({ quote_expired: 'The older words.' });
    await flush();
    expect(store.view().step).toBe('waiting');
    asked[1]?.answer(WORDS);
    await flush();
    expect(store.view()).toEqual({ step: 'ready', sentences: WORDS });
  });

  it('is never waited for on a page that names none, as the public pages', async () => {
    const fetching = vi.fn();
    const store = createErrorWords(fetching, () => () => undefined);
    expect(await settledYet(store.ready('quote_expired'))).toBe(true);
    expect(fetching).not.toHaveBeenCalled();
  });
});

import { isShortError } from './short-errors';

// The browser's copy of the error sentences. The page names the file (`ErrorWordsFile`); it is
// asked for once the page stands, or at the first failure if that comes sooner. Kept apart from
// React, with the request and the clock handed in, so the rules are tested without a browser.

/** How long a failure waits for the file before the page's own short sentence is said. */
export const ERROR_WORDS_WAIT_MS = 4_000;

/** When a request that brings nothing is given up, so a later failure can ask again. */
const GIVE_UP_MS = 60_000;

export type Sentences = Readonly<Record<string, string>>;

/** What a failure can be said with now. A new object for each change, so React sees it. */
export type ErrorWordsView =
  | { step: 'waiting' }
  | { step: 'ready'; sentences: Sentences }
  /** Not to be had for now: the short set speaks. */
  | { step: 'gone' };

export const WAITING: ErrorWordsView = { step: 'waiting' };
export const GONE: ErrorWordsView = { step: 'gone' };

/** The file's sentences, or `missing` when the server has no such version any more. */
export type FetchSentences = (href: string) => Promise<Sentences | 'missing'>;

export function createErrorWords(
  fetchSentences: FetchSentences,
  /** Runs `then` after `ms`; answers what stops it. */
  after: (ms: number, then: () => void) => () => void,
) {
  let href: string | undefined;
  let view: ErrorWordsView = WAITING;
  let missing = false;
  let request: Promise<void> | undefined;
  const readers = new Set<() => void>();

  function change(next: ErrorWordsView): void {
    if (next === view) return;
    view = next;
    for (const read of readers) read();
  }

  function ask(): Promise<void> {
    if (href === undefined || missing || view.step === 'ready') return Promise.resolve();
    if (request !== undefined) return request;
    const asked = href;
    const mine = fetchSentences(asked)
      .catch(() => undefined)
      .then((answer) => {
        // The page has named another version since.
        if (href !== asked) return;
        request = undefined;
        missing = answer === 'missing';
        change(
          answer === undefined || answer === 'missing'
            ? GONE
            : { step: 'ready', sentences: answer },
        );
      });
    request = mine;
    return mine;
  }

  return {
    view: () => view,
    subscribe: (read: () => void) => {
      readers.add(read);
      return () => {
        readers.delete(read);
      };
    },
    /** The file of the version the page is of. */
    name: (next: string) => {
      if (next === href) return;
      href = next;
      missing = false;
      request = undefined;
      change(WAITING);
    },
    /** Asks for the file, unless it is here, on its way, or gone with its version. */
    ask,
    /**
     * Settles once a failure can be said: at once when the page has the sentence itself, or no
     * file; else when the file is here, cannot be had, or has kept the person waiting long
     * enough. A file that kept one failure waiting keeps no other: the next is said at once.
     */
    ready: (key?: string): Promise<void> => {
      if (key !== undefined && isShortError(key)) return Promise.resolve();
      if (view.step === 'gone' && request !== undefined) return Promise.resolve();
      return new Promise((resolve) => {
        const stop = after(ERROR_WORDS_WAIT_MS, () => {
          if (view.step === 'waiting') change(GONE);
          resolve();
        });
        void ask().then(() => {
          stop();
          resolve();
        });
      });
    },
  };
}

async function fetchFile(href: string): Promise<Sentences | 'missing'> {
  const response = await fetch(href, { signal: AbortSignal.timeout(GIVE_UP_MS) });
  if (response.status === 404) return 'missing';
  if (!response.ok) throw new Error(`error sentences: ${String(response.status)}`);
  return (await response.json()) as Sentences;
}

/** The page's own copy; the server never asks for the file, so there it stays as it is. */
export const errorWords = createErrorWords(fetchFile, (ms, then) => {
  const timer = setTimeout(then, ms);
  return () => {
    clearTimeout(timer);
  };
});

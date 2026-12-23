/** What a search box with suggestions shows under itself. */
export type SuggestState<T> =
  | { kind: 'closed' }
  /** `long` once the wait is worth a word to a screen reader. */
  | { kind: 'waiting'; long: boolean }
  | { kind: 'found'; items: readonly T[] }
  | { kind: 'nothing' }
  | { kind: 'failed' };

/**
 * Asks for what the words find. It has to reject when the search did not work, or the box says that
 * nothing was found: a server action answers a refusal as a result, so the caller turns that one
 * into an error. `signal` ends when the words have changed, which stops a `fetch` but not a server
 * action, and Next sends those one after another: a slow answer to old words holds up the last.
 */
export type FindSuggestions<T> = (words: string, signal: AbortSignal) => Promise<readonly T[]>;

/** Between the last key and the question, so that a word typed fast is asked for once. */
export const PAUSE_MS = 200;
const LONG_WAIT_MS = 1000;

export interface SuggestSearch<T> {
  /** The person typed: the words as they stand now. */
  typed: (text: string, find: FindSuggestions<T>) => void;
  /** What the box holds, after each drawing: words the page itself put there end the search. */
  drawn: (text: string) => void;
  /** Asks for the same words once more, after a failure. */
  again: (find: FindSuggestions<T>) => void;
  close: () => void;
}

/** The words that are asked for: a space more is the same question. */
export const wordsOf = (text: string): string => text.trim().replace(/\s+/g, ' ');

/**
 * The waiting and asking of a search box with suggestions, apart from React. An answer counts only
 * while its words are the last ones typed: a late one is dropped, as is a late failure, and what
 * an earlier word found is gone as soon as the words change.
 */
export function suggestSearch<T>(
  show: (state: SuggestState<T>) => void,
  from: number,
): SuggestSearch<T> {
  let asked: string | undefined;
  let last: string | undefined;
  // The page may write what is typed in its own way (in capitals), so the text that comes with the
  // next drawing after a key is the person's, whatever it is.
  let fromKeys = false;
  let going = new AbortController();
  let timers: ReturnType<typeof setTimeout>[] = [];

  const stop = () => {
    going.abort();
    timers.forEach(clearTimeout);
    timers = [];
  };
  const ask = (words: string, find: FindSuggestions<T>, pause: number) => {
    stop();
    asked = words;
    const mine = new AbortController();
    going = mine;
    show({ kind: 'waiting', long: false });
    const answer = (state: SuggestState<T>) => {
      if (mine.signal.aborted) return;
      stop();
      show(state);
    };
    const run = async () => {
      try {
        const items = await find(words, mine.signal);
        answer(items.length === 0 ? { kind: 'nothing' } : { kind: 'found', items });
      } catch {
        answer({ kind: 'failed' });
      }
    };
    timers = [
      setTimeout(() => void run(), pause),
      setTimeout(() => {
        show({ kind: 'waiting', long: true });
      }, pause + LONG_WAIT_MS),
    ];
  };
  const close = () => {
    stop();
    asked = undefined;
    show({ kind: 'closed' });
  };
  return {
    typed: (text, find) => {
      fromKeys = true;
      const words = wordsOf(text);
      if (words === asked) return;
      if (words.length < from) close();
      else ask(words, find, PAUSE_MS);
    },
    drawn: (text) => {
      if (text !== last && !fromKeys && asked !== undefined) close();
      last = text;
      fromKeys = false;
    },
    again: (find) => {
      if (asked !== undefined) ask(asked, find, 0);
    },
    close,
  };
}

/** Where the list stands, in the pixels of the window. */
export interface SuggestPlace {
  left: number;
  width: number;
  /** One of the two: under the box, or above it. */
  top?: number;
  bottom?: number;
  maxHeight: number;
}

const GAP = 4;
const EDGE = 8;
const TALLEST = 320;
/** With less room than this under the box, the list goes to the side that has more. */
const ENOUGH = 200;
const NARROWEST = 256;

/**
 * The place of the list beside its box, inside the part of the window that can be seen: a phone's
 * keyboard covers the rest, and only `seen` (the browser's `visualViewport`) knows of it.
 */
export function suggestPlace(
  box: { left: number; top: number; bottom: number; width: number },
  seen: { left: number; top: number; width: number; height: number },
  windowHeight: number,
): SuggestPlace {
  const under = seen.top + seen.height - box.bottom - GAP - EDGE;
  const above = box.top - seen.top - GAP - EDGE;
  const width = Math.min(Math.max(box.width, NARROWEST), seen.width - 2 * EDGE);
  const left = Math.max(
    seen.left + EDGE,
    Math.min(box.left, seen.left + seen.width - EDGE - width),
  );
  const down = under >= ENOUGH || under >= above;
  return {
    left,
    width,
    ...(down ? { top: box.bottom + GAP } : { bottom: windowHeight - box.top + GAP }),
    maxHeight: Math.max(0, Math.min(TALLEST, down ? under : above)),
  };
}

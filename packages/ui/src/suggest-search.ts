/** What a search box with suggestions shows under itself. */
export type SuggestState<T> =
  | { kind: 'closed' }
  /** `long` once the wait is worth a word to a screen reader. */
  | { kind: 'waiting'; long: boolean }
  | { kind: 'found'; items: readonly T[] }
  | { kind: 'nothing' }
  | { kind: 'failed' };

/** Asks for what the words find; `signal` ends when the words have changed. */
export type FindSuggestions<T> = (words: string, signal: AbortSignal) => Promise<readonly T[]>;

/** Between the last key and the question, so that a word typed fast is asked for once. */
export const PAUSE_MS = 200;
const LONG_WAIT_MS = 1000;

export interface SuggestSearch<T> {
  /** The words as they stand now. */
  typed: (text: string, find: FindSuggestions<T>) => void;
  /** Asks for the same words once more, after a failure. */
  again: (find: FindSuggestions<T>) => void;
  close: () => void;
}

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
      const words = text.trim().replace(/\s+/g, ' ');
      if (words === asked) return;
      if (words.length < from) close();
      else ask(words, find, PAUSE_MS);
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

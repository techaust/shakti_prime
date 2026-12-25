/**
 * Words typed into a page that keeps them for the person until they are sent: they come back in
 * the same tab, after another page or a reload, for as long as the person is signed in. They stand
 * under the person's own id. Whoever signs in next in the tab reads none of them, and signing out
 * takes them away (`profile-menu.tsx`). Where the browser keeps nothing, the page's memory does.
 */

/** What was typed, by the thing it belongs to, then by its box. */
export type KeptWords = Readonly<Record<string, Readonly<Record<string, string>>>>;

export const NO_WORDS: KeptWords = {};

const PREFIX = 'bos-kept-words:';
let now: { person: string; words: KeptWords } | undefined;
const readers = new Set<() => void>();

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Only what this file could have written: anything else is no words. */
function readWords(text: string | null): KeptWords {
  if (text === null) return NO_WORDS;
  try {
    const read: unknown = JSON.parse(text);
    if (
      isRecord(read) &&
      Object.values(read).every(
        (boxes) => isRecord(boxes) && Object.values(boxes).every((w) => typeof w === 'string'),
      )
    ) {
      return read as KeptWords;
    }
  } catch {
    // Not ours, so there are none.
  }
  return NO_WORDS;
}

/** Works on the browser's own store, which a private window may refuse. */
function inStore<T>(work: (store: Storage) => T): T | undefined {
  try {
    return work(window.sessionStorage);
  } catch {
    return undefined;
  }
}

/** Takes away what stands under any id but this one. */
function dropOthers(person: string | undefined): void {
  inStore((store) => {
    for (const key of Object.keys(store)) {
      if (key.startsWith(PREFIX) && key !== `${PREFIX}${person ?? ''}`) store.removeItem(key);
    }
  });
}

/** The person's words; the same object until they change. */
export function keptWords(person: string): KeptWords {
  if (now?.person !== person) {
    dropOthers(person);
    const text = inStore((store) => store.getItem(`${PREFIX}${person}`)) ?? null;
    now = { person, words: readWords(text) };
  }
  return now.words;
}

export function keepWords(person: string, change: (words: KeptWords) => KeptWords): void {
  const words = change(keptWords(person));
  now = { person, words };
  inStore((store) => {
    if (Object.keys(words).length === 0) store.removeItem(`${PREFIX}${person}`);
    else store.setItem(`${PREFIX}${person}`, JSON.stringify(words));
  });
  for (const read of readers) read();
}

/** The person signed out: nothing of theirs stays in the tab. */
export function forgetKeptWords(): void {
  now = undefined;
  dropOthers(undefined);
  for (const read of readers) read();
}

/** For `useSyncExternalStore`: calls `read` after each change. */
export function watchKeptWords(read: () => void): () => void {
  readers.add(read);
  return () => {
    readers.delete(read);
  };
}

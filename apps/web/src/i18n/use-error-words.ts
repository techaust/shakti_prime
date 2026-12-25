'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useContext, useEffect, useSyncExternalStore } from 'react';
import { errorWords, GONE, WAITING, type ErrorWordsView } from './error-words';
import { ErrorWordsHref } from './error-words-provider';
import type { ErrorKey } from './types';

/** What the sentence is for, where the key alone does not say it. */
export interface SentenceUse {
  /** The failure has a reference, so our own side failed. */
  reference?: string | undefined;
  /** Something a record says about itself (why a file was refused), not the answer to a press. */
  fact?: boolean;
  /** Only the key's own sentence will do: no answer where nobody has words for it. */
  known?: boolean;
}

/** The page's own sentences: the short set, and those the server put on this page. */
type Own = ReturnType<typeof useTranslations<'errors'>>;

const serverView = () => WAITING;

/** The sentence for a key with what is here now; undefined while the file may still come. */
function sentenceOf(
  key: string,
  { reference, fact = false, known = false }: SentenceUse,
  own: Own,
  view: ErrorWordsView | undefined,
): string | undefined {
  if (own.has(key as ErrorKey)) return own(key as ErrorKey);
  if (view?.step === 'waiting') return undefined;
  if (view?.step === 'ready' && Object.hasOwn(view.sentences, key)) return view.sentences[key];
  if (known) return undefined;
  // No key is ever shown: one nobody has words for reads as the general sentence.
  const refused = view?.step === 'gone' && !fact && reference === undefined;
  return own(refused ? 'not_saved' : 'internal');
}

/**
 * The error sentences while a component renders (docs/08-design-system.md §11). Undefined while
 * the file with them may still come: show nothing until then. `wanted` is the key to be shown now,
 * or true when any may be: then the file is asked for, unless the page has the sentence itself, and
 * the wait has an end. Undefined costs nothing.
 *
 * This and `useSayError()` are the only ways to an `errors.*` sentence in a client component;
 * `client-namespaces.test.ts` holds that.
 */
export function useErrorWords(wanted: string | true | undefined) {
  const own = useTranslations('errors');
  const href = useContext(ErrorWordsHref);
  // The server's page and its first moment in the browser are the same: neither has the file.
  const here = useSyncExternalStore(errorWords.subscribe, errorWords.view, serverView);
  const view = href === undefined ? undefined : here;
  const waits =
    view?.step === 'waiting' &&
    wanted !== undefined &&
    (wanted === true || !own.has(wanted as ErrorKey));
  useEffect(() => {
    if (!waits || href === undefined) return;
    // This runs before the provider's own effect, on a page that opens with a failure.
    errorWords.name(href);
    void errorWords.ready();
  }, [waits, href]);
  return (key: string, use: SentenceUse = {}) => sentenceOf(key, use, own, view);
}

/**
 * The sentence for a failure as it lands, for what is said outside a component's rendering: a
 * toast, an upload's message. `settle()` has waited for the file by then.
 */
export function useSayError(): (key: string, reference?: string) => string {
  const own = useTranslations('errors');
  const href = useContext(ErrorWordsHref);
  return useCallback(
    (key, reference) => {
      const here = errorWords.view();
      const view = href === undefined ? undefined : here.step === 'waiting' ? GONE : here;
      return sentenceOf(key, { reference }, own, view) ?? own('internal');
    },
    [own, href],
  );
}

'use client';

import type { AsReadChange } from '@shakti/contracts';
import type { ChangedFactsProps } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { formatDateTime } from '../../screens/format';
import type { CommandFailure } from './use-command';

/**
 * How the page names a fact, and shows its value. One without `show` is only named: nobody can
 * agree to it from the notice, so the page has to be opened again.
 */
export interface FactWords<V> {
  label: ReactNode;
  show?: (value: V) => ReactNode;
}

/** The words of every fact that `seen` holds, by its name. */
export type AsReadWords<F> = { [K in keyof F]-?: FactWords<F[K]> };

/** One refusal, as it is shown and as it is answered. */
interface Told<F> {
  attempt: number;
  /** The page's own facts when it was told, to know a page that was read again since. */
  page: string;
  /** What the person had read before it, and what they have read with it. */
  was: F;
  seen: F;
  /** The facts it could show then, whose values now are in `seen`; the others are only named. */
  shown: readonly string[];
  asRead: AsReadChange;
}

const reload = () => {
  window.location.reload();
};

/** Who changed it last and when, as far as this person may be told; no sentence where neither. */
export function lastChangeWords(
  t: ReturnType<typeof useTranslations<'common.changed'>>,
  { by, at }: Pick<AsReadChange, 'by' | 'at'>,
): string[] {
  const who = by === null ? undefined : by.kind === 'person' ? by.name : t(by.kind);
  const when = at === null ? undefined : formatDateTime(at);
  if (when === undefined) return who === undefined ? [] : [t('lastBy', { who })];
  return [who === undefined ? t('lastAt', { when }) : t('lastAtBy', { when, who })];
}

/**
 * The facts a press sends with it (`seen`), and what to show when the command answers that they
 * are no longer so (`assertAsRead()` in `packages/domain`). `page` holds the facts as the page
 * shows them, by the names of the command's input; `words` says how it shows each of them.
 *
 * What the notice shows and what the next press sends are one: after a refusal `seen` takes the
 * value now of each fact shown, until the page is read again or the press passes. A fact that is
 * only named keeps what the page had, so that press stays refused, and the notice asks to open the
 * page again. A question's own words that name a fact are made from `seen` too.
 *
 * `changed` is for `Question`'s `changed`, or for `ChangedFacts` in a form; show it wherever `seen`
 * is sent. `otherFailure` is a failure with a sentence of its own, which may stand beside it.
 */
export function useAsRead<F extends object>(
  page: F,
  failure: CommandFailure | undefined,
  words: AsReadWords<F>,
  /** For a form that can open its page again and keep what was typed; else the page is loaded anew. */
  openAgain: () => void = reload,
): {
  seen: F;
  changed: ChangedFactsProps | undefined;
  otherFailure: CommandFailure | undefined;
} {
  const t = useTranslations('common.changed');
  const notSet = useTranslations('common')('notSet');
  const [told, setTold] = useState<Told<F>>();
  const pageNow = JSON.stringify(page);

  const wordsOf = (name: string): FactWords<F[keyof F]> | undefined =>
    Object.hasOwn(words, name) ? words[name as keyof F] : undefined;

  let last = told;
  if (failure === undefined) {
    // The press passed, or another thing is shown now.
    if (told !== undefined) setTold((last = undefined));
  } else if (failure.asRead !== undefined && failure.attempt !== told?.attempt) {
    const { asRead, attempt } = failure;
    const was = told?.page === pageNow ? told.seen : page;
    const shown = asRead.changed.filter((name) => wordsOf(name)?.show !== undefined);
    // The command read these through the page's own DTO, so they are of the page's own types.
    const now = Object.fromEntries(shown.map((name) => [name, asRead.now[name]])) as Partial<F>;
    last = { attempt, page: pageNow, was, seen: { ...was, ...now }, shown, asRead };
    setTold(last);
  }
  const standing = last?.page === pageNow ? last : undefined;

  function notice({ attempt, was, seen, shown, asRead }: Told<F>): ChangedFactsProps {
    const { changed } = asRead;
    const unread = changed.some((name) => !shown.includes(name));
    const value = (show: (value: F[keyof F]) => ReactNode, fact: F[keyof F]) =>
      fact === null || fact === undefined ? notSet : show(fact);
    return {
      attempt,
      title: t('heading'),
      detail: [...lastChangeWords(t, asRead), t(unread ? 'nextOpenAgain' : 'next')].join(' '),
      wasLabel: t('was'),
      nowLabel: t('now'),
      facts: changed.flatMap((id) => {
        const fact = wordsOf(id);
        if (fact === undefined) return [];
        const { label } = fact;
        const show = shown.includes(id) ? fact.show : undefined;
        const name = id as keyof F;
        return {
          id,
          label,
          ...(show === undefined
            ? {}
            : { values: { was: value(show, was[name]), now: value(show, seen[name]) } }),
        };
      }),
      openAgain: unread ? { label: t('openAgain'), onPress: openAgain } : undefined,
    };
  }

  return {
    seen: standing?.seen ?? page,
    changed: standing === undefined ? undefined : notice(standing),
    otherFailure: failure?.asRead === undefined ? failure : undefined,
  };
}

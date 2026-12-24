'use client';

import type { ChangedFactsProps } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { formatDateTime } from '../../screens/format';
import type { CommandFailure } from './use-command';

/** How the page names a fact, and shows its value; without `show` it is only named. */
export interface FactWords<V> {
  label: ReactNode;
  show?: (value: V) => ReactNode;
}

interface Told<F> {
  attempt: number;
  /** The page's own facts when it was told, to know a page that was read again since. */
  page: string;
  was: F;
  now: F;
}

/**
 * The facts a press sends with it (`seen`), and what to show when the command answers that they
 * are no longer so (`assertAsRead()` in `packages/domain`). `page` holds the facts as the page
 * shows them, by the names of the command's input. After a refusal `seen` is what the answer gave,
 * so the next press is of what the person now has before them, until the page is read again.
 *
 * `changed(words)` is for `Question`'s `changed`, or for `ChangedFacts` in a form; show it wherever
 * `seen` is sent, since a press after a refusal agrees to what it says.
 */
export function useAsRead<F extends object>(
  page: F,
  failure: CommandFailure | undefined,
): {
  seen: F;
  changed: (words: { [K in keyof F]-?: FactWords<F[K]> }) => ChangedFactsProps | undefined;
} {
  const t = useTranslations('common.changed');
  const notSet = useTranslations('common')('notSet');
  const [told, setTold] = useState<Told<F>>();
  const pageNow = JSON.stringify(page);
  let last = told;
  const asRead = failure?.asRead;
  if (asRead !== undefined && failure?.attempt !== told?.attempt) {
    const was = told?.page === pageNow ? told.now : page;
    // The command read these through the page's own DTO, so they are of the page's own types.
    const now = { ...was, ...(asRead.now as Partial<F>) };
    last = { attempt: failure?.attempt ?? 0, page: pageNow, was, now };
    setTold(last);
  }

  return {
    seen: last?.page === pageNow ? last.now : page,
    changed: (words) => {
      if (asRead === undefined || last === undefined) return undefined;
      const { was, now } = last;
      const { by, at } = asRead;
      const who = by === null ? undefined : by.kind === 'person' ? by.name : t(by.kind);
      const when = at === null ? undefined : formatDateTime(at);
      const lastChange =
        when === undefined
          ? who === undefined
            ? []
            : [t('lastBy', { who })]
          : [who === undefined ? t('lastAt', { when }) : t('lastAtBy', { when, who })];
      const value = <V>(show: (value: V) => ReactNode, fact: V) =>
        fact === null || fact === undefined ? notSet : show(fact);
      return {
        attempt: last.attempt,
        title: t('heading'),
        detail: [...lastChange, t('next')].join(' '),
        wasLabel: t('was'),
        nowLabel: t('now'),
        facts: asRead.changed.flatMap((id) => {
          const name = id as keyof F;
          const fact = Object.hasOwn(words, name) ? words[name] : undefined;
          if (fact === undefined) return [];
          const { label, show } = fact;
          return {
            id,
            label,
            ...(show === undefined
              ? {}
              : { values: { was: value(show, was[name]), now: value(show, now[name]) } }),
          };
        }),
      };
    },
  };
}

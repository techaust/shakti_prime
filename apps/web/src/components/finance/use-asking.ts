'use client';

import { toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { ActionResult } from '../../actions/result';
import type { ErrorKey } from '../../i18n/types';
import { useCommand } from '../screens/use-command';
import { LIST_PLACE } from './list-place-id';
import { isChanged, useChangeWords } from './use-change-words';
import { useFailureWords } from './use-failure-text';

/**
 * A question of a money screen before its command runs. `question` goes to `AskedQuestion`: it
 * says why the act was refused, or what changed since the page was read, and stays while the act is
 * on its way. Each opening starts anew,
 * with a key of its own and no word of the last refusal. Once the act is done the page is read
 * again, or `to` opened; a refused one reads it again as the question is put away, since somebody
 * else may have changed the record. With no signal nothing is read, which would lose the page.
 */
export function useAsking<T, I>(
  action: (input: I, key?: unknown) => Promise<ActionResult<T>>,
  /** A refusal the question says with a sentence of its own: the reason and that sentence's key. */
  own?: { reason: string; key: ErrorKey },
) {
  const common = useTranslations('common');
  const router = useRouter();
  const [opening, setOpening] = useState(0);
  const [open, setOpen] = useState(false);
  const { run, pending, failure } = useCommand(action, String(opening));
  const refusal = useFailureWords(
    failure,
    own !== undefined && failure?.error === own.reason ? own.key : failure?.error,
  );
  const changeWords = useChangeWords();
  const moved = isChanged(failure?.error);
  const done = useRef(false);

  // The act may take away its own button, and the focus with it.
  useEffect(
    () => () => {
      if (!done.current) return;
      done.current = false;
      requestAnimationFrame(() => {
        if (document.activeElement !== document.body) return;
        (document.getElementById(LIST_PLACE) ?? document.getElementById('main-content'))?.focus();
      });
    },
    [],
  );

  return {
    failure,
    ask: () => {
      setOpening((n) => n + 1);
      setOpen(true);
    },
    run: (input: I, said: (data: T) => string, to?: Route) => {
      run(input, (data) => {
        done.current = true;
        setOpen(false);
        toast.success(said(data));
        if (to === undefined) router.refresh();
        else router.push(to);
      });
    },
    question: {
      open,
      onOpenChange: (next: boolean) => {
        setOpen(next);
        if (next || failure === undefined || failure.error === 'connection_lost') return;
        // What changed may take the button away, as the act itself does.
        done.current = moved;
        router.refresh();
      },
      pending,
      moved,
      error: failure?.changed === undefined ? refusal : changeWords(failure.changed),
      failed: common('openFailed'),
    },
  };
}

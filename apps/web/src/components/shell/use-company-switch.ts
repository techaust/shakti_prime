'use client';

import { toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { unstable_rethrow } from 'next/navigation';
import { useEffect, useTransition, type RefObject } from 'react';
import { switchEntity } from '../../actions/auth';
import type { FormState } from '../../actions/auth';
import { errorWords } from '../../i18n/error-words';
import { useSayError } from '../../i18n/use-error-words';
import { connectionDropped } from '../screens/settle';
import { leavePage } from './leave-page';

/**
 * The company a change is on its way to. Kept outside the shell, since the change ends in a
 * redirect, after which Next.js draws the shell afresh and the keyboard focus is on nothing.
 */
let onItsWay: { entityId: number | undefined } | undefined;

/** The action's answer, or a failure when none came: the page stays, with what was typed in it. */
async function answered(answer: Promise<FormState>): Promise<FormState> {
  try {
    return await answer;
  } catch (error) {
    unstable_rethrow(error);
    // A press whose answer got lost is said too; the way to the new page is not a failure.
    return { error: connectionDropped(error) ? 'connection_lost' : 'internal' };
  }
}

/**
 * Once the company chosen is shown, gives the focus to the switcher's button, unless the person
 * has already gone on to something else on the page.
 */
export function useFocusAfterSwitch(
  shown: number | undefined,
  button: RefObject<HTMLButtonElement | null>,
): void {
  useEffect(() => {
    if (onItsWay === undefined || onItsWay.entityId !== shown) return;
    onItsWay = undefined;
    if (document.activeElement === null || document.activeElement === document.body) {
      button.current?.focus();
    }
  }, [shown, button]);
}

/**
 * Changes the company being viewed (`switchEntity`) and opens `returnTo`: one company the person
 * holds a role in, or undefined for all of them. What is unsaved on the page is asked about first.
 * A failure is said in a toast and changes nothing.
 */
export function useCompanySwitch(): {
  pending: boolean;
  switchTo: (entityId: number | undefined, returnTo: string) => void;
} {
  const sayError = useSayError();
  const app = useTranslations('app');
  const [pending, startTransition] = useTransition();
  function switchTo(entityId: number | undefined, returnTo: string) {
    const form = new FormData();
    form.set('entityId', entityId === undefined ? '' : String(entityId));
    form.set('returnTo', returnTo);
    leavePage((stayed) => {
      onItsWay = { entityId };
      startTransition(async () => {
        const result = await answered(switchEntity(form));
        if (result.error === undefined) return;
        await errorWords.ready(result.error);
        onItsWay = undefined;
        stayed();
        toast.error(sayError(result.error, result.reference), {
          ...(result.reference === undefined
            ? {}
            : { description: app('reference', { reference: result.reference }) }),
        });
      });
    });
  }
  return { pending, switchTo };
}

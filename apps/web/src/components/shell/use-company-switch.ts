'use client';

import { toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { unstable_rethrow } from 'next/navigation';
import type { TransitionStartFunction } from 'react';
import { switchEntity } from '../../actions/auth';
import type { FormState } from '../../actions/auth';
import { errorWords } from '../../i18n/error-words';
import { useSayError } from '../../i18n/use-error-words';
import { DRAWN_FOR_FIELD } from '../../opened-for-said';
import { lookIfRefused } from '../screens/look-if-refused';
import { chooseHere } from '../screens/company-tabs';
import { connectionDropped } from '../screens/settle';
import { thisPage } from '../screens/this-page';
import { noteSwitch } from './focus-after-switch';
import { leavePage } from './leave-page';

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
 * Changes the company being viewed (`switchEntity`) and opens `returnTo`: one company the person
 * holds a role in, or undefined for all of them. What is unsaved on the page is asked about first.
 * A failure is said in a toast and changes nothing. `start` belongs to the button that shows the
 * change is on its way, since the menu the choice was made in is gone by then.
 */
export function useCompanySwitch(
  start: TransitionStartFunction,
): (entityId: number | undefined, returnTo: string) => void {
  const sayError = useSayError();
  const app = useTranslations('app');
  return (entityId, returnTo) => {
    const form = new FormData();
    form.set('entityId', entityId === undefined ? '' : String(entityId));
    form.set('returnTo', returnTo);
    form.set(DRAWN_FOR_FIELD, thisPage()?.person ?? '');
    leavePage((stayed) => {
      noteSwitch({ entityId });
      chooseHere({ company: entityId ?? null });
      start(async () => {
        const result = await answered(switchEntity(form));
        if (result.error === undefined) return;
        lookIfRefused(result.error);
        await errorWords.ready(result.error);
        noteSwitch(undefined);
        chooseHere(undefined);
        stayed();
        toast.error(sayError(result.error, result.reference), {
          ...(result.reference === undefined
            ? {}
            : { description: app('reference', { reference: result.reference }) }),
        });
      });
    });
  };
}

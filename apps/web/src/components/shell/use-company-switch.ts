'use client';

import { toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useTransition, type RefObject } from 'react';
import { switchEntity } from '../../actions/auth';
import type { ErrorKey } from '../../i18n/types';

/**
 * The company a change is on its way to. Kept outside the shell, since the change ends in a
 * redirect, after which Next.js draws the shell afresh and the keyboard focus is on nothing.
 */
let onItsWay: { entityId: number | undefined } | undefined;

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
 * holds a role in, or undefined for all of them. A failure is said in a toast and changes nothing.
 */
export function useCompanySwitch(): {
  pending: boolean;
  switchTo: (entityId: number | undefined, returnTo: string) => void;
} {
  const errors = useTranslations('errors');
  const app = useTranslations('app');
  const [pending, startTransition] = useTransition();
  function switchTo(entityId: number | undefined, returnTo: string) {
    const form = new FormData();
    form.set('entityId', entityId === undefined ? '' : String(entityId));
    form.set('returnTo', returnTo);
    onItsWay = { entityId };
    startTransition(async () => {
      const result = await switchEntity(form);
      if (result.error === undefined) return;
      onItsWay = undefined;
      const key = result.error as ErrorKey;
      toast.error(errors(errors.has(key) ? key : 'internal'), {
        ...(result.reference === undefined
          ? {}
          : { description: app('reference', { reference: result.reference }) }),
      });
    });
  }
  return { pending, switchTo };
}

'use client';

import { toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useTransition } from 'react';
import { switchEntity } from '../../actions/auth';
import type { ErrorKey } from '../../i18n/types';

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
    startTransition(async () => {
      const result = await switchEntity(form);
      if (result.error === undefined) return;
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

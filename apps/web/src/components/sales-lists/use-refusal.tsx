'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import type { ErrorKey } from '../../i18n/types';
import type { CommandFailure } from '../screens/use-command';

/**
 * Why a step was refused, as a question or a band says it where it stands (`FailureMessage` is an
 * alert of its own): the catalogue's sentence, with the reference of an unexpected failure.
 */
export function useRefusal(): (failure: CommandFailure | undefined) => ReactNode {
  const errors = useTranslations('errors');
  const app = useTranslations('app');
  return function refusal(failure) {
    if (failure === undefined) return undefined;
    const key = failure.error as ErrorKey;
    return (
      <>
        {errors(errors.has(key) ? key : 'internal')}
        {failure.reference === undefined ? null : (
          <span className="block">{app('reference', { reference: failure.reference })}</span>
        )}
      </>
    );
  };
}

/** The button of the page's More menu, which takes the focus back when its question closes. */
export const moreButton = (label: string) => () => [
  [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === label),
  document.getElementById('main-content'),
];

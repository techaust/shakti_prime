'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useErrorWords } from '../../i18n/use-error-words';
import type { CommandFailure } from '../screens/use-command';

/**
 * Why a step was refused, as a question or a band says it where it stands (`FailureMessage` is an
 * alert of its own): the catalogue's sentence, with the reference of an unexpected failure.
 */
export function useRefusal(failure: CommandFailure | undefined): ReactNode {
  const words = useErrorWords(failure?.error);
  const app = useTranslations('app');
  if (failure === undefined) return undefined;
  const { error, reference } = failure;
  const sentence = failure.sentence ?? words(error, { reference });
  if (sentence === undefined) return undefined;
  return (
    <>
      {sentence}
      {reference === undefined ? null : (
        <span className="block">{app('reference', { reference })}</span>
      )}
    </>
  );
}

/** The button of the page's More menu, which takes the focus back when its question closes. */
export const moreButton = (label: string) => () => [
  [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === label),
  document.getElementById('main-content'),
];

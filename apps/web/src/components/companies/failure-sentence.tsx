'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useErrorWords } from '../../i18n/use-error-words';
import type { CommandFailure } from '../screens/use-command';

/**
 * Why an act was refused, for the kit's `Question`, which says it as an alert of its own: the
 * sentence, with the reference of an unexpected one. Nothing while there is no failure.
 */
export function useFailureSentence(failure: CommandFailure | undefined): ReactNode {
  const app = useTranslations('app');
  const words = useErrorWords(failure?.sentence === undefined ? failure?.error : undefined);
  if (failure === undefined) return undefined;
  const { reference } = failure;
  return (
    <>
      {failure.sentence ?? words(failure.error, { reference })}
      {reference === undefined ? null : (
        <span className="block">{app('reference', { reference })}</span>
      )}
    </>
  );
}

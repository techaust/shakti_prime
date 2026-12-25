'use client';

import { FailedState } from '@shakti/ui/failed-state';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { useErrorWords } from '../../i18n/use-error-words';
import type { CommandFailure } from './use-command';

/**
 * In the place of a list, a record or a part of the page whose read failed (docs/08-design-system.md
 * §6): what is missing, why, and Try again. An empty list there would say that there is nothing. The
 * rest of the page stays, and Try again reads the page anew, or the part alone where it reads for
 * itself (`again`).
 */
export function ReadFailed({
  title,
  failure,
  again,
}: {
  title: string;
  failure: CommandFailure;
  /** A part that reads for itself, such as a panel: its own read. */
  again?: { pending: boolean; read: () => void };
}) {
  const shell = useTranslations('shell');
  const app = useTranslations('app');
  const words = useErrorWords(failure.sentence === undefined ? failure.error : undefined);
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const { reference } = failure;
  return (
    <FailedState
      title={title}
      detail={failure.sentence ?? words(failure.error, { reference })}
      {...(reference === undefined ? {} : { reference: app('reference', { reference }) })}
      retryLabel={shell('partRetry')}
      pending={again?.pending ?? refreshing}
      onRetry={
        again?.read ??
        (() => {
          startTransition(() => {
            router.refresh();
          });
        })
      }
    />
  );
}

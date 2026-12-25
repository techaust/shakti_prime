'use client';

import { FailedState } from '@shakti/ui/failed-state';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import type { CommandFailure } from '../screens/use-command';

/**
 * In place of a list, or of a part of a page, that could not be read: the page, its views and what
 * was searched stay, and Try again reads it once more (docs/08-design-system.md §6). Never the words
 * of an empty list.
 */
export function ListFailed({
  title,
  detail,
  failure,
}: {
  title: string;
  detail: string;
  failure: CommandFailure | undefined;
}) {
  const t = useTranslations('salesLists');
  const app = useTranslations('app');
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <FailedState
      title={title}
      detail={detail}
      {...(failure?.reference === undefined
        ? {}
        : { reference: app('reference', { reference: failure.reference }) })}
      retryLabel={t('tryAgain')}
      pending={pending}
      onRetry={() => {
        startTransition(() => {
          router.refresh();
        });
      }}
    />
  );
}

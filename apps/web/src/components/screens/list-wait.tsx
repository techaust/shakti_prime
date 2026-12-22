'use client';

import { Button, Skeleton } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { FailureMessage } from './failure';
import type { CommandFailure } from './use-command';

/**
 * What stands in the place of a list that is still being read, or whose read failed: never the
 * list of the company before, nor the sentence of an empty list (`useScopedList`).
 */
export function ListWait({
  failure,
  onRetry,
}: {
  failure?: CommandFailure | undefined;
  onRetry?: () => void;
}) {
  const t = useTranslations('common.list');
  if (failure === undefined) {
    return (
      <div role="status">
        <span className="sr-only">{t('loading')}</span>
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  return (
    <div className="flex flex-col items-start gap-2">
      <FailureMessage failure={failure} />
      <p>{t('notLoaded')}</p>
      <Button variant="secondary" onClick={onRetry}>
        {t('tryAgain')}
      </Button>
    </div>
  );
}

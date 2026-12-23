'use client';

import { Button, Skeleton } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { FailureMessage } from './failure';
import type { CommandFailure } from './use-command';

/**
 * What stands in the place of a list that is still being read, or whose read failed: never the
 * list of the company before, nor the sentence of an empty list (`useScopedList`). Try again goes
 * with the failure, so the keyboard's place moves to the company's box, named by its id, or to
 * the block that waits where there is no box.
 */
export function ListWait({
  failure,
  onRetry,
  boxId,
}: {
  failure?: CommandFailure | undefined;
  onRetry?: () => void;
  boxId?: string;
}) {
  const t = useTranslations('common.list');
  const block = useRef<HTMLDivElement>(null);
  if (failure === undefined) {
    return (
      <div ref={block} tabIndex={-1} role="status">
        <span className="sr-only">{t('loading')}</span>
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  return (
    <div ref={block} tabIndex={-1} className="flex flex-col items-start gap-2">
      <FailureMessage failure={failure} />
      <p>{t('notLoaded')}</p>
      <Button
        variant="secondary"
        onClick={() => {
          (document.getElementById(boxId ?? '') ?? block.current)?.focus();
          onRetry?.();
        }}
      >
        {t('tryAgain')}
      </Button>
    </div>
  );
}

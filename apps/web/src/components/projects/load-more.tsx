'use client';

import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { FailureMessage } from '../screens/failure';
import type { useMoreRows } from './use-more-rows';

/** The foot of a list that has more: its button, and why the last press brought nothing. */
export function LoadMore({
  list,
}: {
  list: Pick<ReturnType<typeof useMoreRows>, 'more' | 'pending' | 'failure' | 'loadMore'>;
}) {
  const t = useTranslations('common');
  return (
    <>
      <FailureMessage failure={list.failure} />
      {list.more ? (
        <div>
          <Button variant="secondary" pending={list.pending} onClick={list.loadMore}>
            {t('loadMore')}
          </Button>
        </div>
      ) : null}
    </>
  );
}

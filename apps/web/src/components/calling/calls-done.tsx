'use client';

import { Button, EmptyState } from '@shakti/ui';
import { DoneIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';

/** Calling with no lead open: every call is made, and those of later today are one press away. */
export function CallsDone({
  later,
  onOpenLater,
}: {
  /** How many calls are due later today. */
  later: number;
  /** Opens the list of them; absent while it is open. */
  onOpenLater: (() => void) | undefined;
}) {
  const t = useTranslations('calling.done');
  return (
    <EmptyState
      icon={<DoneIcon />}
      title={t('title')}
      message={t(later > 0 ? 'later' : 'nothing', { count: later })}
      {...(later > 0 && onOpenLater !== undefined
        ? {
            action: (
              <Button variant="secondary" onClick={onOpenLater}>
                {t('openLater')}
              </Button>
            ),
          }
        : {})}
    />
  );
}

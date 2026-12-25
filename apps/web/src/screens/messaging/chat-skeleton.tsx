'use client';

import { Skeleton } from '@shakti/ui';
import { useTranslations } from 'next-intl';

/** The shape of a chat while it is read (M7). */
export function ChatSkeleton() {
  const t = useTranslations('messaging.thread');
  return (
    <div role="status" aria-label={t('loading')} className="flex min-w-0 flex-col gap-3">
      <Skeleton className="h-6 w-48" />
      <Skeleton className="h-4 w-32" />
      <Skeleton className="mt-4 h-14 w-3/5 rounded-xl" />
      <Skeleton className="h-14 w-1/2 self-end rounded-xl" />
      <Skeleton className="h-14 w-2/5 rounded-xl" />
      <Skeleton className="mt-4 h-28 w-full rounded-xl" />
    </div>
  );
}

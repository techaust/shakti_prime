import { Skeleton } from '@shakti/ui';
import { ListSkeleton } from '@shakti/ui/skeletons';
import { useTranslations } from 'next-intl';

/** The list's own shape: its title, its views and its lines. */
export default function Loading() {
  return (
    <div className="mx-auto flex w-full flex-col gap-5">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="max-w-form h-9 w-full" />
      <ListSkeleton label={useTranslations('projects')('loading')} rows={8} />
    </div>
  );
}

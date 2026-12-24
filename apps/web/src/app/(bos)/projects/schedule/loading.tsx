import { Skeleton } from '@shakti/ui';
import { BoardSkeleton } from '@shakti/ui/skeletons';
import { useTranslations } from 'next-intl';

/** The schedule's own shape: its title, its views, the day and its columns. */
export default function Loading() {
  return (
    <div className="mx-auto flex w-full flex-col gap-5">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-9 w-80 max-w-full" />
      <Skeleton className="h-control max-md:h-control-phone w-72 max-w-full" />
      <BoardSkeleton label={useTranslations('schedule')('loading')} columns={5} />
    </div>
  );
}

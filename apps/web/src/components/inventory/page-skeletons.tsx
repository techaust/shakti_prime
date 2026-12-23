import { Skeleton } from '@shakti/ui';
import { ListSkeleton, RecordSkeleton } from '@shakti/ui/skeletons';
import { getTranslations } from 'next-intl/server';

/** A stock screen with a list while its first page is on its way: the title, the tabs, the rows. */
export async function ListPageSkeleton() {
  const t = await getTranslations('listWait');
  return (
    <div className="flex w-full flex-col gap-5">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-control max-md:h-control-phone w-full max-w-lg" />
      <ListSkeleton label={t('loading')} />
    </div>
  );
}

/** A stock record while it is on its way. */
export async function RecordPageSkeleton() {
  const t = await getTranslations('listWait');
  return <RecordSkeleton label={t('record')} />;
}

import { Skeleton } from '@shakti/ui';
import { ListSkeleton, RecordSkeleton } from '@shakti/ui/skeletons';
import { getTranslations } from 'next-intl/server';

/** A list of buying on its way: the title, the tabs, the filters and the rows. */
export async function BuyingListLoading() {
  const t = await getTranslations('buying');
  return (
    <div className="flex w-full flex-col gap-5">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-control max-md:h-control-phone w-full max-w-lg" />
      <ListSkeleton label={t('loadingList')} />
    </div>
  );
}

/** An order, a vendor or a form of buying on its way. */
export async function BuyingRecordLoading() {
  return <RecordSkeleton label={(await getTranslations('buying'))('loadingRecord')} />;
}

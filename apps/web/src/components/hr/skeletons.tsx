import { Skeleton } from '@shakti/ui';
import { FormSkeleton, ListSkeleton, RecordSkeleton } from '@shakti/ui/skeletons';
import { getTranslations } from 'next-intl/server';

// The shapes of a person's own pages and of HR's while they are on their way.

/** A page of a list or of a month: its title, its tabs and what it holds. */
export async function ListSkeletonPage() {
  const t = await getTranslations('myWork');
  return (
    <div className="flex w-full flex-col gap-5">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-9 w-full" />
      <ListSkeleton label={t('loadingList')} />
    </div>
  );
}

/** One claim, one day or one leave, with its facts. */
export async function RecordSkeletonPage() {
  const t = await getTranslations('myWork');
  return <RecordSkeleton label={t('loadingRecord')} />;
}

/** A form saved as a whole. */
export async function FormSkeletonPage({ fields }: { fields: number }) {
  const t = await getTranslations('myWork');
  return <FormSkeleton label={t('loadingForm')} fields={fields} />;
}

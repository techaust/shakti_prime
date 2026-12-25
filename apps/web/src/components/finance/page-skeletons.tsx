import { Skeleton } from '@shakti/ui';
import { FormSkeleton, ListSkeleton, RecordSkeleton } from '@shakti/ui/skeletons';
import { getTranslations } from 'next-intl/server';

// The shapes of the money screens while they are on their way: a list, a record and a form.

/** A list: its title, its tabs, its filter row and its rows. */
export async function MoneyListSkeleton() {
  const t = await getTranslations('money');
  return (
    <div className="flex w-full flex-col gap-5">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-control max-md:h-control-phone w-full max-w-lg" />
      <ListSkeleton label={t('loadingList')} />
    </div>
  );
}

/** A record: its title and band, and its facts beside its main part. */
export async function MoneyRecordSkeleton() {
  const t = await getTranslations('money');
  return <RecordSkeleton label={t('loadingRecord')} />;
}

/** A form that is saved as a whole. */
export async function MoneyFormSkeleton({ fields }: { fields: number }) {
  const t = await getTranslations('money');
  return <FormSkeleton label={t('loadingForm')} fields={fields} />;
}

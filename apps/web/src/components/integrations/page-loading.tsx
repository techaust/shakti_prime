import { Skeleton } from '@shakti/ui';
import { FormSkeleton, ListSkeleton, RecordSkeleton } from '@shakti/ui/skeletons';
import { useTranslations } from 'next-intl';

/** A page of this area on its way, in the shape it will have: its header, then a list or a form. */
export function PageLoading({ shape }: { shape: 'list' | 'record' | 'form' }) {
  const t = useTranslations('systems.loading');
  if (shape === 'record') return <RecordSkeleton label={t('record')} />;
  return (
    <div className="flex w-full flex-col gap-6">
      <div aria-hidden className="flex flex-col gap-2">
        <Skeleton className="h-7 w-56 max-w-full" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      {shape === 'form' ? (
        <FormSkeleton label={t('form')} />
      ) : (
        <ListSkeleton label={t('list')} />
      )}
    </div>
  );
}

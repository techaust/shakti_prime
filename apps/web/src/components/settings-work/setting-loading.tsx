import { Skeleton } from '@shakti/ui';
import { FormSkeleton, ListSkeleton } from '@shakti/ui/skeletons';
import { useTranslations } from 'next-intl';

/** A page of these settings on its way: its title, then the shape of its list or its form. */
export function SettingLoading({ shape }: { shape: 'list' | 'form' }) {
  const t = useTranslations('settingsWork');
  return (
    <div
      className={`mx-auto flex w-full flex-col gap-6 ${shape === 'form' ? 'max-w-form' : 'max-w-detail'}`}
    >
      <div aria-hidden className="flex flex-col gap-2">
        <Skeleton className="h-7 w-56 max-w-full" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      {shape === 'form' ? (
        <FormSkeleton label={t('loadingForm')} />
      ) : (
        <ListSkeleton label={t('loadingList')} />
      )}
    </div>
  );
}

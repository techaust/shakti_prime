import { FormSkeleton, ListSkeleton, RecordSkeleton } from '@shakti/ui/skeletons';
import { useTranslations } from 'next-intl';

/** A settings page on its way: a list, one record, or a form, each in its own shape. */
export function ListLoading({ rows = 6 }: { rows?: number }) {
  return <ListSkeleton label={useTranslations('settingsParts')('loading')} rows={rows} />;
}

export function RecordLoading() {
  return <RecordSkeleton label={useTranslations('settingsParts')('loading')} />;
}

export function FormLoading({ fields = 5 }: { fields?: number }) {
  return <FormSkeleton label={useTranslations('settingsParts')('loading')} fields={fields} />;
}

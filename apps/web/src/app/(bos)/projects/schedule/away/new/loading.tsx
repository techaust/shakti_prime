import { FormSkeleton } from '@shakti/ui/skeletons';
import { useTranslations } from 'next-intl';

export default function Loading() {
  return <FormSkeleton label={useTranslations('schedule')('loading')} />;
}

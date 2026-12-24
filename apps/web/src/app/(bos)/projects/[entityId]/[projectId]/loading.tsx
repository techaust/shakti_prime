import { RecordSkeleton } from '@shakti/ui/skeletons';
import { useTranslations } from 'next-intl';

export default function Loading() {
  return <RecordSkeleton label={useTranslations('projects.page')('loadingProject')} />;
}

import { ListSkeleton } from '@shakti/ui/skeletons';
import { useTranslations } from 'next-intl';

export default function Loading() {
  return <ListSkeleton label={useTranslations('approvals')('loading')} />;
}

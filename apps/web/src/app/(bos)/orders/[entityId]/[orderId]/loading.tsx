import { RecordSkeleton } from '@shakti/ui/skeletons';
import { getTranslations } from 'next-intl/server';

export default async function Loading() {
  return <RecordSkeleton label={(await getTranslations('salesLists'))('loading')} />;
}

import { ListSkeleton } from '@shakti/ui/skeletons';
import { getTranslations } from 'next-intl/server';

export default async function Loading() {
  return <ListSkeleton label={(await getTranslations('salesLists'))('loading')} />;
}

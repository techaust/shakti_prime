import { FormSkeleton } from '@shakti/ui/skeletons';
import { getTranslations } from 'next-intl/server';

export default async function Loading() {
  return <FormSkeleton label={(await getTranslations('salesLists'))('loading')} />;
}

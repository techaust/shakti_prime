import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PricedRecordPage } from '../../../../../components/pricing/priced-record-page';
import { navRequires } from '../../../../../nav';
import { screenTitle } from '../../../../../screens/access';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('price-master'),
    (await getTranslations('catalogue'))('views.items'),
  );
}

/** One item, at an address of its own that can be sent (`PricedRecordPage`). */
export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  return <PricedRecordPage kind="items" id={(await params).id} />;
}

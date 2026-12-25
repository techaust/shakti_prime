import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { EditRecordPage } from '../../../../../../components/catalogue/form-pages';
import { navRequires } from '../../../../../../nav';
import { screenTitle } from '../../../../../../screens/access';
import { PRICES } from '../../../../../../screens/prices';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('price-master'),
    (await getTranslations('catalogue'))('item.edit'),
  );
}

/** Edit an item's details (`EditRecordPage`). */
export default async function EditItemPage({ params }: { params: Promise<{ id: string }> }) {
  return <EditRecordPage base={PRICES} kind="items" id={(await params).id} />;
}

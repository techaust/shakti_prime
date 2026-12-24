import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { EditRecordPage } from '../../../../../../components/catalogue/form-pages';
import { navAnyOf, navRequires } from '../../../../../../nav';
import { screenTitle } from '../../../../../../screens/access';
import { CATALOGUE } from '../../../../../../screens/prices';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('catalogue'),
    (await getTranslations('catalogue'))('item.edit'),
    navAnyOf('catalogue'),
  );
}

/** Edit an item's details (`EditRecordPage`). */
export default async function EditItemPage({ params }: { params: Promise<{ id: string }> }) {
  return <EditRecordPage base={CATALOGUE} kind="items" id={(await params).id} />;
}

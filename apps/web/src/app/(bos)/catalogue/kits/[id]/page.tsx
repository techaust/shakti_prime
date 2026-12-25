import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { KeptRecordPage } from '../../../../../components/catalogue/kept-record-page';
import { navAnyOf, navRequires } from '../../../../../nav';
import { screenTitle } from '../../../../../screens/access';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('catalogue'),
    (await getTranslations('catalogue'))('views.kits'),
    navAnyOf('catalogue'),
  );
}

/** One kit, at an address of its own that can be sent (`KeptRecordPage`). */
export default async function KitPage({ params }: { params: Promise<{ id: string }> }) {
  return <KeptRecordPage kind="kits" id={(await params).id} />;
}

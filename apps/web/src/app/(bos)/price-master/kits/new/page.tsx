import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { NewRecordPage } from '../../../../../components/catalogue/form-pages';
import { navRequires } from '../../../../../nav';
import { screenTitle } from '../../../../../screens/access';
import { PRICES } from '../../../../../screens/prices';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('price-master'),
    (await getTranslations('catalogue'))('kitForm.createTitle'),
  );
}

/** Add a kit, for whoever changes what every company sells (`NewRecordPage`). */
export default function NewKitPage() {
  return <NewRecordPage base={PRICES} kind="kits" />;
}

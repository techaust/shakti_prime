import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { NewRecordPage } from '../../../../../components/catalogue/form-pages';
import { navAnyOf, navRequires } from '../../../../../nav';
import { screenTitle } from '../../../../../screens/access';
import { CATALOGUE } from '../../../../../screens/prices';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('catalogue'),
    (await getTranslations('catalogue'))('kitForm.createTitle'),
    navAnyOf('catalogue'),
  );
}

/** Add a kit, for whoever changes what every company sells (`NewRecordPage`). */
export default function NewKitPage() {
  return <NewRecordPage base={CATALOGUE} kind="kits" />;
}

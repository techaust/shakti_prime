import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listKits } from '../../../../actions/catalogue';
import { KeptKits } from '../../../../components/catalogue/kept-kits';
import { KeptListPage } from '../../../../components/catalogue/kept-list-page';
import { navAnyOf, navRequires } from '../../../../nav';
import { screenTitle } from '../../../../screens/access';
import type { AddressParams } from '../../../../screens/sales-lists';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('catalogue'),
    (await getTranslations('catalogue'))('views.kits'),
    navAnyOf('catalogue'),
  );
}

/** The kits of Items and kits, as `/catalogue` shows the items. */
export default function CatalogueKitsPage({
  searchParams,
}: {
  searchParams: Promise<AddressParams>;
}) {
  return (
    <KeptListPage
      kind="kits"
      searchParams={searchParams}
      read={listKits}
      list={(first, asked) => <KeptKits first={first} input={asked} />}
    />
  );
}

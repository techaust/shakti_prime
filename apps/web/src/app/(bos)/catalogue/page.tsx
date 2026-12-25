import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listItems } from '../../../actions/catalogue';
import { KeptItems } from '../../../components/catalogue/kept-items';
import { KeptListPage } from '../../../components/catalogue/kept-list-page';
import { navAnyOf, navRequires } from '../../../nav';
import { screenAccess, screenTitle } from '../../../screens/access';
import type { AddressParams } from '../../../screens/sales-lists';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('catalogue'),
    (await getTranslations('catalogue'))('title'),
    navAnyOf('catalogue'),
  );
}

/**
 * Items and kits (docs/03-roadmap-appendix/phase1.md §6.1) for whoever keeps the catalogue and
 * reads no price. Whoever reads prices is led to Prices and items, where the same items stand.
 */
export default async function CataloguePage({
  searchParams,
}: {
  searchParams: Promise<AddressParams>;
}) {
  await screenAccess(navRequires('catalogue'));
  return (
    <KeptListPage
      kind="items"
      searchParams={searchParams}
      read={listItems}
      list={(first, asked) => <KeptItems first={first} input={asked} />}
    />
  );
}

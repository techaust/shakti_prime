import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listItems, readCatalogueWrite } from '../../../actions/catalogue';
import { CatalogueTabs } from '../../../components/catalogue/catalogue-tabs';
import { ItemsScreen } from '../../../components/catalogue/items-screen';
import { FailureMessage } from '../../../components/screens/failure';
import { Page } from '../../../components/shell/page';
import { navAnyOf, navRequires } from '../../../nav';
import { screenAccess, screenTitle } from '../../../screens/access';
import { firstFailure } from '../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('catalogue'),
    (await getTranslations('catalogue'))('title'),
    navAnyOf('catalogue'),
  );
}

/**
 * Catalogue › Items (INV-01): the items every company sells; the kits have a page of their own
 * beside it, so each loads only its own grid. Anyone who reads prices or keeps the catalogue
 * opens it; adding and
 * changing items needs `catalogue.write`, which the commands check as well.
 */
export default async function CataloguePage() {
  const { can } = await screenAccess(navRequires('catalogue'));
  if (!navAnyOf('catalogue').some((g) => can(g.key, g.scope))) notFound();
  const t = await getTranslations('catalogue');

  const first = await listItems({ limit: 50 });
  // Products are shared: changes are offered only while the person acts for every company.
  const write = await readCatalogueWrite();
  const canWrite = write.ok && write.data === 'now';
  // An items file goes through the imports, which need `imports.write` as well (C5).
  const canImport = canWrite && can('imports.write', 'entity');
  return (
    <Page title={t('title')} description={t('intro')}>
      <CatalogueTabs
        current="items"
        label={t('sections')}
        items={t('itemsTab')}
        kits={t('kitsTab')}
      />
      {write.ok && (write.data === 'all_companies' || write.data === 'executive') ? (
        <p role="note" className="bg-info-soft border-border rounded-md border px-4 py-3">
          {write.data === 'all_companies' ? t('groupNote') : t('groupNoteAsk')}
        </p>
      ) : null}
      {first.ok ? (
        <ItemsScreen initialPage={first.data} canWrite={canWrite} canImport={canImport} />
      ) : (
        <FailureMessage failure={firstFailure(first)} />
      )}
    </Page>
  );
}

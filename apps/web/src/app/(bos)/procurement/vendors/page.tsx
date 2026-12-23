import { executeQuery, requestCoversAllCompanies, UPLOAD_LIMITS } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listVendors } from '../../../../actions/procurement';
import { ProcurementTabs } from '../../../../components/procurement/procurement-tabs';
import { VendorsScreen } from '../../../../components/procurement/vendors-screen';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { quoteCompanies, orderTabs } from '../companies';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('procurement'), (await getTranslations('procurement'))('title'));
}

/** A supplier quote's document limits, from `UPLOAD_LIMITS`. */
function quoteDocumentLimit() {
  const found = UPLOAD_LIMITS.vendor_quote;
  if (found === undefined) throw new Error('no upload limits for vendor_quote');
  return { contentTypes: [...found.contentTypes], maxBytes: found.maxBytes };
}

/**
 * Procurement › Vendors (INV-04, docs/03-roadmap-appendix/phase3.md §6.3): the group's vendor
 * list. Whoever reads stock or writes purchase orders opens it; adding and changing vendors needs
 * `procurement.po.write`, and quotes are shown and recorded only with `procurement.rate.read`, as
 * the commands and queries check again. `?vendor=` (a vendor the ⌘K palette found) opens their sheet.
 */
export default async function VendorsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
} = {}) {
  const { principal, access, can } = await screenAccess(navRequires('procurement'));
  const asked = (await searchParams)?.vendor;
  const vendor = typeof asked === 'string' && UUID.test(asked) ? asked : undefined;
  const t = await getTranslations('procurement');
  const first = await listVendors({ limit: 50 });
  const readsRates = can('procurement.rate.read', 'entity');
  const canWrite = can('procurement.po.write', 'entity');
  const coversGroup =
    readsRates && canWrite
      ? await executeQuery(principal, {}, (ctx) => requestCoversAllCompanies(ctx), {
          name: 'procurement.vendors.coversAll',
        })
      : false;
  const companies = readsRates
    ? quoteCompanies(principal, access.entities, coversGroup, t('wholeGroup'))
    : [];
  return (
    <Page title={t('title')} description={t('intro')}>
      <ProcurementTabs
        current="vendors"
        {...orderTabs(can, t)}
        label={t('sections')}
        vendors={t('vendorsTab')}
        compare={readsRates ? t('compareTab') : undefined}
      />
      {first.ok ? (
        <VendorsScreen
          key={vendor ?? 'all'}
          openVendor={vendor}
          initialPage={first.data}
          powers={{
            canWrite,
            canRecordQuotes: readsRates && canWrite && companies.length > 0,
            quoteCompanies: companies,
            companyNames: Object.fromEntries(
              access.entities
                .filter((e) => principal.entityIds.includes(e.entityId))
                .map((e) => [e.entityId, e.entityName]),
            ),
          }}
          uploadLimit={quoteDocumentLimit()}
        />
      ) : (
        <FailureMessage failure={firstFailure(first)} />
      )}
    </Page>
  );
}

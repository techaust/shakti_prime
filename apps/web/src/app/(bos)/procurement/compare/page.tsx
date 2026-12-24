import { EmptyState } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { compareQuotes } from '../../../../actions/procurement';
import { CompareScreen } from '../../../../components/procurement/compare-screen';
import { ReadAgain } from '../../../../components/procurement/read-again';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { VENDORS_PATH } from '../../../../screens/buying-links';
import { firstFailure } from '../../../../screens/result';
import { rateCompanies } from '../companies';

export const dynamic = 'force-dynamic';

/** The comparison needs the menu's grant and the supplier rates' own. */
const COMPARE_REQUIRES = [
  ...navRequires('procurement'),
  { key: 'procurement.rate.read', scope: 'entity' },
] as const;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(COMPARE_REQUIRES, (await getTranslations('procurement.compare'))('title'));
}

/**
 * Procurement › Compare (INV-04): supplier quotes side by side for one company, for a holder of
 * `procurement.rate.read` only; anyone else gets the not-found screen, as for any screen their
 * grants do not open, and the query refuses them as well.
 */
export default async function ComparePage() {
  const { principal, access, can } = await screenAccess(navRequires('procurement'));
  if (!can('procurement.rate.read', 'entity')) notFound();
  const [t, vendors] = await Promise.all([
    getTranslations('procurement.compare'),
    getTranslations('buying.vendors'),
  ]);
  const companies = rateCompanies(principal, access.entities);
  const first = companies[0];
  const result = first === undefined ? undefined : await compareQuotes({ entityId: first.id });
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      back={{ href: VENDORS_PATH, label: vendors('title') }}
    >
      {result === undefined ? (
        <EmptyState message={t('noCompany')} />
      ) : result.ok ? (
        <CompareScreen initial={result.data} companies={companies} />
      ) : (
        <ReadAgain
          title={t('failed')}
          failure={firstFailure(result) ?? { error: 'internal', attempt: 0 }}
        />
      )}
    </Page>
  );
}

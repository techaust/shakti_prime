import { missingPaperDetails } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listEntities } from '../../../../actions/org';
import { CompaniesTable } from '../../../../components/companies/companies-table';
import { ReadFailed } from '../../../../components/companies/read-failed';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-companies'),
    (await getTranslations('companies'))('title'),
  );
}

/** Settings › Companies: every company the caller works in, and what its papers still lack. */
export default async function CompaniesPage() {
  await screenAccess(navRequires('settings-companies'));
  const t = await getTranslations('companies');
  const companies = await listEntities();
  return (
    <Page title={t('title')} description={t('intro')} width="detail">
      {companies.ok ? (
        <CompaniesTable
          rows={companies.data.map((company) => ({
            company,
            missing: missingPaperDetails(company),
          }))}
        />
      ) : (
        <ReadFailed failure={firstFailure(companies)} />
      )}
    </Page>
  );
}

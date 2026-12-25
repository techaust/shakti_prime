import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listLenders } from '../../../../actions/loans';
import { CompanyTabs } from '../../../../components/companies/company-tabs';
import { ReadFailed } from '../../../../components/companies/read-failed';
import { LendersScreen } from '../../../../components/loans/lenders-screen';
import { DrawnFor } from '../../../../components/shell/drawn-for';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { companyOnPage } from '../../../../screens/company-page';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-lenders'),
    (await getTranslations('loans'))('lenders.title'),
  );
}

/**
 * Settings › Lenders (`admin.entities.write`, docs/03-roadmap-appendix/phase4.md §6.2): each
 * company's list of the banks and schemes its customers borrow from, which the loan form offers.
 */
export default async function LendersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-lenders'));
  const { company, companies } = companyOnPage(screen, (await searchParams).company);
  const lenders = await listLenders({ entityId: company.id });
  if (!lenders.ok) {
    const t = await getTranslations('loans');
    return (
      <Page
        title={t('lenders.title')}
        description={t('lenders.intro')}
        width="detail"
        tabs={
          <CompanyTabs
            companies={companies}
            current={company.id}
            hrefFor={(id) => `/settings/lenders?company=${String(id)}`}
          />
        }
      >
        <ReadFailed failure={firstFailure(lenders)} />
      </Page>
    );
  }
  return (
    <DrawnFor>
      <LendersScreen
        key={company.id}
        company={company}
        companies={companies}
        lenders={lenders.data}
      />
    </DrawnFor>
  );
}

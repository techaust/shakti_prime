import type { EntityDto } from '@shakti/contracts';
import { missingPaperDetails, UPLOAD_LIMITS } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import { listCompanyBranding } from '../../../../../actions/files';
import { listEntities, loadCompanyNumbers } from '../../../../../actions/org';
import { CompanyDetailsForm } from '../../../../../components/companies/company-forms';
import { CompanyScreen } from '../../../../../components/companies/company-screen';
import { ReadFailed } from '../../../../../components/companies/read-failed';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { detailsToChange } from '../../../../../screens/companies';
import { companyParam } from '../../../../../screens/customers';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-companies'),
    (await getTranslations('companies'))('title'),
  );
}

/** The logo's and letterhead's limits, for the uploader to check before it sends a byte. */
function brandingLimits() {
  const limit = (purpose: 'entity_logo' | 'letterhead') => {
    const found = UPLOAD_LIMITS[purpose];
    if (found === undefined) throw new Error(`no upload limits for ${purpose}`);
    return { contentTypes: [...found.contentTypes], maxBytes: found.maxBytes };
  };
  return { entity_logo: limit('entity_logo'), letterhead: limit('letterhead') };
}

/**
 * Settings › Companies, one company: what its papers print and what they lack, its bank account and
 * its numbers; with `?edit=` the form of its details. A company the caller does not work in is
 * not found, as one that does not exist; one of theirs that is not being viewed leads to the list.
 */
export default async function CompanyPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('settings-companies'));
  const entityId = companyParam((await params).id);
  if (entityId === undefined || !access.entities.some((e) => e.entityId === entityId)) notFound();
  // Another of their companies was chosen at the top while this one was open.
  if (!principal.entityIds.includes(entityId)) redirect('/settings/companies');
  const edit = detailsToChange((await searchParams).edit);
  const companies = await listEntities();
  if (!companies.ok) {
    const t = await getTranslations('companies');
    return (
      <Page
        title={t('title')}
        back={{ href: '/settings/companies', label: t('backTo') }}
        width="detail"
      >
        <ReadFailed failure={firstFailure(companies)} />
      </Page>
    );
  }
  const company = companies.data.find((c) => c.id === entityId);
  if (company === undefined) notFound();
  if (edit !== undefined)
    return (
      <DrawnFor>
        <CompanyDetailsForm company={company} start={edit} />
      </DrawnFor>
    );
  return <WholeCompany company={company} />;
}

async function WholeCompany({ company }: { company: EntityDto }) {
  const [branding, numbers] = await Promise.all([
    listCompanyBranding(),
    loadCompanyNumbers({ entityId: company.id }),
  ]);
  const files = branding.ok ? branding.data.filter((f) => f.entityId === company.id) : [];
  const current = (purpose: 'entity_logo' | 'letterhead') =>
    files.find((f) => f.purpose === purpose);
  return (
    <DrawnFor>
      <CompanyScreen
        company={company}
        missing={missingPaperDetails(company)}
        branding={{ entity_logo: current('entity_logo'), letterhead: current('letterhead') }}
        brandingFailure={firstFailure(branding)}
        limits={brandingLimits()}
        numbers={numbers.ok ? numbers.data : undefined}
        numbersFailure={firstFailure(numbers)}
      />
    </DrawnFor>
  );
}

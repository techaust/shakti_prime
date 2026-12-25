import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listAttendanceSites } from '../../../../actions/attendance';
import { OfficesScreen, OfficeTabs } from '../../../../components/hr/offices-screen';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { DrawnFor } from '../../../../components/shell/drawn-for';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { settingCompany } from '../../../../screens/setting-company';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('hr-offices'),
    (await getTranslations('hr.attendance.offices'))('title'),
  );
}

/**
 * HR › Offices (HR2, docs/03-roadmap-appendix/phase5.md §7.4): a company's offices and hubs
 * (`?company=`), kept by HR with `hr.employee.write` through F4's `hr.attendance.site.set`.
 */
export default async function OfficesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('hr-offices'));
  const { entityId, name, companies } = settingCompany(screen, (await searchParams).company);
  const company = { id: entityId, name };
  const t = await getTranslations('hr.attendance.offices');
  const sites = await listAttendanceSites({ entityId: company.id });
  const failure = firstFailure(sites);
  if (!sites.ok || failure !== undefined) {
    return (
      <Page
        title={t('title')}
        description={t('intro')}
        width="detail"
        tabs={<OfficeTabs companies={companies} current={company.id} />}
      >
        {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      </Page>
    );
  }
  return (
    <DrawnFor>
      <OfficesScreen
        key={company.id}
        company={company}
        companies={companies}
        sites={sites.data.sites}
        defaultRadius={WORKSHOP_DEFAULTS.attendance.geofenceMetres}
      />
    </DrawnFor>
  );
}

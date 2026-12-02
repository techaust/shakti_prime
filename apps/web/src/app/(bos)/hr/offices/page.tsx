import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listAttendanceSites } from '../../../../actions/attendance';
import { OfficesScreen } from '../../../../components/hr/offices-screen';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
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
  const { principal, access, activeEntityId } = await screenAccess(navRequires('hr-offices'));
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const t = await getTranslations('hr.attendance.offices');
  const sites = await listAttendanceSites({ entityId });
  const names = companyNames(access);
  return (
    <Page title={t('title')} description={t('intro')}>
      {sites.ok ? (
        <OfficesScreen
          entityId={entityId}
          companies={Object.fromEntries(
            principal.entityIds.map((id) => [id, names[id] ?? String(id)]),
          )}
          sites={sites.data.sites}
          defaultRadius={WORKSHOP_DEFAULTS.attendance.geofenceMetres}
        />
      ) : (
        <FailureMessage failure={firstFailure(sites)} />
      )}
    </Page>
  );
}

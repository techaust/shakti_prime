import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import { getEmployee, readEmployeeLeaving, readPersonStanding } from '../../../../../actions/hr';
import { PersonScreen } from '../../../../../components/hr/person-screen';
import { StandingSection } from '../../../../../components/leaving/standing';
import { FailureMessage } from '../../../../../components/screens/failure';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { PERSON_HEADING, standingLinks } from '../../../../../screens/leaving';
import { visibleNav } from '../../../../../screens/menu-access';
import { firstFailure } from '../../../../../screens/result';
import { requestCompanies } from '../../companies';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('my-leave'), (await getTranslations('hr.person'))('title'));
}

/**
 * A person's page (docs/03-roadmap-appendix/phase5.md §5): their details, shift, manager and
 * leave, and for HR what still stands in the name of somebody who left. Everyone may open their own, as HR › Leave links it; an approver the people they may
 * read; anyone else gets the not-found screen, since row security hides the record.
 */
export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { principal, access, can } = await screenAccess(navRequires('my-leave'));
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sheet = await getEmployee({ id });
  if (!sheet.ok && sheet.error === 'employee_missing') notFound();
  const t = await getTranslations('hr.person');
  const canEdit = can('hr.employee.write', 'all');
  const employee = sheet.ok ? sheet.data.employee : undefined;
  const [leaving, standing] = await Promise.all([
    canEdit && employee?.active === true ? readEmployeeLeaving({ id }) : undefined,
    canEdit && employee?.userId != null
      ? readPersonStanding({ userId: employee.userId })
      : undefined,
  ]);
  return (
    <Page
      title={
        sheet.ok ? (
          <span id={PERSON_HEADING} tabIndex={-1} className="outline-none">
            {sheet.data.employee.name}
          </span>
        ) : (
          t('title')
        )
      }
      description={t('intro')}
      width="detail"
    >
      {standing?.ok === false ? <FailureMessage failure={firstFailure(standing)} /> : null}
      {employee?.active === false && employee.userId !== null && standing?.ok === true ? (
        <StandingSection
          name={employee.name}
          standing={standing.data}
          companies={companyNames(access)}
          links={standingLinks(visibleNav(principal.permissions), employee.userId)}
        />
      ) : null}
      {sheet.ok ? (
        <PersonScreen
          sheet={sheet.data}
          companies={requestCompanies(principal, access)}
          canEdit={canEdit}
          leaving={
            canEdit
              ? {
                  leaving: leaving?.ok === true ? leaving.data : undefined,
                  closesItself: WORKSHOP_DEFAULTS.hr.signInAfterLeaving === 'close',
                  standing: standing?.ok === true ? standing.data : undefined,
                }
              : undefined
          }
        />
      ) : (
        <FailureMessage failure={firstFailure(sheet)} />
      )}
    </Page>
  );
}

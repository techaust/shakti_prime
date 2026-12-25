import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import {
  listCheckInsToReview,
  listRegularisations,
  readTeamAttendanceDay,
  readTeamAttendanceMonth,
} from '../../../../../actions/attendance';
import { TeamAttendanceScreen } from '../../../../../components/hr/team-attendance-screen';
import { FailureMessage } from '../../../../../components/screens/failure';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { attendanceCursor, dateParam, offeredMonths } from '../../../../../screens/attendance';
import { companyParam } from '../../../../../screens/customers';
import { istDay } from '../../../../../screens/ist';
import { firstFailure } from '../../../../../screens/result';
import { istMonth, monthKey, monthParam, monthParts } from '../../../../../screens/stock-valuation';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('hr-attendance-team'),
    (await getTranslations('hr.attendance.team'))('title'),
  );
}

/**
 * Team attendance (HR2, docs/03-roadmap-appendix/phase5.md §7.4, PRD HR-01): for a company
 * (`?company=`), a day (`?date=`, today in India unless named) and a month (`?month=`), the people
 * the caller's `hr.attendance.read` covers, the check-ins waiting for review and the requests to
 * correct a day; each list a page of 50 at its own cursor.
 */
export default async function TeamAttendancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const guard = screenAccess(navRequires('hr-attendance-team'));
  const { principal, access, activeEntityId } = await guard;
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const company = asked ?? activeEntityId ?? principal.entityIds[0];
  if (company === undefined) notFound();
  const now = new Date();
  const months = offeredMonths(istMonth(now));
  const askedMonth = monthParam(query.month);
  const view = {
    company,
    date: dateParam(query.date) ?? istDay(now),
    month: askedMonth !== undefined && months.includes(askedMonth) ? askedMonth : (months[0] ?? ''),
    dayCursor: attendanceCursor(query.dayCursor),
    monthCursor: attendanceCursor(query.monthCursor),
    reviewCursor: attendanceCursor(query.reviewCursor),
    requestCursor: attendanceCursor(query.requestCursor),
  };
  const t = await getTranslations('hr.attendance.team');
  const names = await getTranslations('stockValuation');
  const [day, month, review, requests] = await Promise.all([
    readTeamAttendanceDay({ entityId: company, date: view.date, cursor: view.dayCursor }),
    readTeamAttendanceMonth({ entityId: company, month: view.month, cursor: view.monthCursor }),
    listCheckInsToReview({ entityId: company, cursor: view.reviewCursor }),
    listRegularisations({ entityId: company, view: 'waiting', cursor: view.requestCursor }),
  ]);
  const failure = firstFailure(day, month, review, requests);
  const companies = companyNames(access);
  return (
    <Page title={t('title')} description={t('intro')}>
      {day.ok && month.ok && review.ok && requests.ok && failure === undefined ? (
        <TeamAttendanceScreen
          view={view}
          companies={Object.fromEntries(
            principal.entityIds.map((id) => [id, companies[id] ?? String(id)]),
          )}
          months={months.map((m) => ({
            value: m,
            label: names('monthLabel', {
              month: names(`months.${monthKey(m)}`),
              year: monthParts(m).year,
            }),
          }))}
          day={day.data}
          month={month.data}
          review={review.data}
          requests={requests.data}
        />
      ) : (
        <FailureMessage failure={failure} />
      )}
    </Page>
  );
}

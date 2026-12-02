import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listRegularisations, readMyAttendanceMonth } from '../../../../actions/attendance';
import { MyAttendanceScreen } from '../../../../components/hr/my-attendance-screen';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { attendanceCursor, offeredMonths } from '../../../../screens/attendance';
import { firstFailure } from '../../../../screens/result';
import { istMonth, monthKey, monthParam, monthParts } from '../../../../screens/stock-valuation';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('hr-attendance'),
    (await getTranslations('hr.attendance.mine'))('title'),
  );
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * My attendance (HR2, docs/03-roadmap-appendix/phase5.md §7.4, PRD HR-01): the caller's own days
 * of a month (`?month=`, `YYYY-MM`, one of the last twelve), of one of their staff records
 * (`?record=`, when they are on the staff of more than one company), and their requests, a page
 * of 50 at a time (`?requestCursor=`).
 */
export default async function MyAttendancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { access } = await screenAccess(navRequires('hr-attendance'));
  const query = await searchParams;
  const months = offeredMonths(istMonth(new Date()));
  const asked = monthParam(query.month);
  const month = asked !== undefined && months.includes(asked) ? asked : (months[0] ?? '');
  const record =
    typeof query.record === 'string' && ID.test(query.record) ? query.record : undefined;
  const t = await getTranslations('hr.attendance.mine');
  const names = await getTranslations('stockValuation');
  const [screen, requests] = await Promise.all([
    readMyAttendanceMonth({ month, ...(record === undefined ? {} : { employeeId: record }) }),
    listRegularisations({ view: 'mine', cursor: attendanceCursor(query.requestCursor) }),
  ]);
  const failure = firstFailure(screen, requests);
  return (
    <Page title={t('title')} description={t('intro')}>
      {screen.ok && requests.ok && failure === undefined ? (
        <MyAttendanceScreen
          screen={screen.data}
          requests={requests.data.rows}
          requestsNext={requests.data.nextCursor}
          months={months.map((m) => ({
            value: m,
            label: names('monthLabel', {
              month: names(`months.${monthKey(m)}`),
              year: monthParts(m).year,
            }),
          }))}
          companies={companyNames(access)}
        />
      ) : (
        <FailureMessage failure={failure} />
      )}
    </Page>
  );
}

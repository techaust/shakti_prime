import { EmptyState } from '@shakti/ui';
import { Section } from '@shakti/ui/section';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listRegularisations, readMyAttendanceMonth } from '../../../../actions/attendance';
import { readDaysOff } from '../../../../actions/hr';
import { AttendanceMonth } from '../../../../components/my-work/attendance-month';
import { Corrections } from '../../../../components/my-work/corrections';
import { MyWorkPage } from '../../../../components/my-work/my-work-page';
import { GrowList } from '../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { ListFilters } from '../../../../components/shell/list-filters';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { offeredMonths } from '../../../../screens/attendance';
import { lastDayOf } from '../../../../screens/calendar-days';
import { companyParam } from '../../../../screens/customers';
import { readGrown, stepsParam, withQuery } from '../../../../screens/grown-list';
import { MY_WORK_TAB_HREF, myAttendanceHref } from '../../../../screens/my-work';
import { firstFailure } from '../../../../screens/result';
import { istMonth, monthParam } from '../../../../screens/stock-valuation';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('hr-attendance'), (await getTranslations('nav'))('hrAttendance'));
}

/**
 * My work, Attendance (docs/runs/phase7/vs-people.md point 13, PRD HR-01): the person's own days
 * of a month (`?month=`, one of the last twelve) as a calendar, the days to look at, and the
 * corrections they asked for. Somebody on the staff of several companies chooses one (`?company=`).
 */
export default async function MyAttendancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('hr-attendance'));
  const query = await searchParams;
  const months = offeredMonths(istMonth(new Date()));
  const asked = monthParam(query.month);
  const month = asked !== undefined && months.includes(asked) ? asked : (months[0] ?? '');
  const company = companyParam(query.company);
  const steps = stepsParam(query.show);
  const [t, words, read, corrections] = await Promise.all([
    getTranslations('myWork.attendance'),
    getTranslations('myWork'),
    readOwnMonth(month, company),
    readGrown(steps, async ({ cursor }) => {
      const page = await listRegularisations({ view: 'mine', cursor: cursor ?? null });
      if (!page.ok) return page;
      return { ok: true, data: { items: page.data.rows, nextCursor: page.data.nextCursor } };
    }),
  ]);
  const failure = firstFailure(read);
  const refused = firstFailure(corrections);
  const own = read.ok ? read.data : undefined;
  const shown = own?.records.find((r) => r.employeeId === own.employeeId)?.entityId;
  const names = companyNames(screen.access);
  const first = own?.records[0]?.entityId;
  const param = shown === undefined || shown === first ? undefined : String(shown);
  const daysOff =
    own?.employeeId == null || month !== months[0]
      ? undefined
      : await readDaysOff({
          employeeId: own.employeeId,
          fromDate: own.today,
          toDate: lastDayOf(month),
        });

  return (
    <MyWorkPage screen={screen} tab="attendance">
      {own !== undefined && own.records.length > 1 && first !== undefined ? (
        <ListFilters
          label={words('company')}
          startsOver={[]}
          filters={[
            {
              param: 'company',
              label: words('company'),
              all: names[first] ?? '',
              options: own.records
                .filter((r) => r.entityId !== first)
                .map((r) => ({ value: String(r.entityId), label: names[r.entityId] ?? '' })),
            },
          ]}
        />
      ) : null}
      {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      {own === undefined ? null : own.employeeId === null ? (
        <EmptyState title={words('notOnStaff.title')} message={words('notOnStaff.note')} />
      ) : (
        <AttendanceMonth
          key={`${own.employeeId}/${own.month}`}
          screen={{ ...own, employeeId: own.employeeId }}
          daysOff={daysOff?.ok === true ? daysOff.data.days : []}
          months={Object.fromEntries(
            months.map((m) => [m, myAttendanceHref(m === months[0] ? undefined : m, param)]),
          )}
        />
      )}
      {refused === undefined ? null : (
        <ReadFailed title={t('corrections.failed')} failure={refused} />
      )}
      {corrections.ok && corrections.data.items.length > 0 ? (
        <Section title={t('corrections.title')}>
          <Corrections rows={corrections.data.items} />
          <GrowList
            shown={corrections.data.items.length}
            steps={steps}
            more={corrections.data.nextCursor !== null}
            href={withQuery(MY_WORK_TAB_HREF.attendance, {
              month: asked,
              company: param,
              show: String(steps + 1),
            })}
          />
        </Section>
      ) : null}
    </MyWorkPage>
  );
}

/** The month of the person's record in `company`, or of their first when they have none there. */
async function readOwnMonth(month: string, company: number | undefined) {
  const read = await readMyAttendanceMonth({ month });
  if (!read.ok || company === undefined) return read;
  const there = read.data.records.find((r) => r.entityId === company);
  if (there === undefined || there.employeeId === read.data.employeeId) return read;
  return readMyAttendanceMonth({ month, employeeId: there.employeeId });
}

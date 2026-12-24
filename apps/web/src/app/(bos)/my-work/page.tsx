import { Skeleton } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { readMyAttendanceMonth } from '../../../actions/attendance';
import { getMyExpenses } from '../../../actions/expenses';
import { getLeaveScreen } from '../../../actions/hr';
import { AskLeaveLink, NewClaimLink } from '../../../components/my-work/actions';
import { MyWorkPage } from '../../../components/my-work/my-work-page';
import {
  ForYouToDo,
  LeaveLeft,
  MoneyToYou,
  MonthSoFar,
  TodayLine,
} from '../../../components/my-work/overview';
import { navAnyOf, navRequires } from '../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../screens/access';
import { dayWithName, monthOfDay } from '../../../screens/calendar-days';
import { istToday } from '../../../screens/ist';
import { monthsToLookAt } from '../../../screens/my-work';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('my-work'),
    (await getTranslations('myWork'))('title'),
    navAnyOf('my-work'),
  );
}

/**
 * My work, Overview (docs/runs/phase7/vs-people.md point 12): whether the person has come in, what
 * waits for them, and their leave, month and claims in numbers. Each part shows once its own read
 * has answered. Somebody on the staff of several companies has the days and the month of each, by
 * its name.
 */
export default async function MyWorkOverviewPage() {
  const screen = await screenAccess(navRequires('my-work'));
  const { can, access } = screen;
  if (!navAnyOf('my-work').some((g) => can(g.key, g.scope))) notFound();
  const today = istToday(new Date());
  const months = can('hr.attendance.record', 'own') ? readOwnMonths(today) : Promise.resolve([]);
  const companies = companyNames(access);
  const leave = can('hr.leave.request', 'own') ? getLeaveScreen() : undefined;
  const claims = getMyExpenses();
  const wait = <Skeleton className="h-32 w-full" />;
  return (
    <MyWorkPage
      screen={screen}
      tab="overview"
      description={
        <Suspense fallback={`${dayWithName(today, 'long')}.`}>
          <TodayLine months={months} today={today} companies={companies} />
        </Suspense>
      }
      secondary={leave === undefined ? null : <AskLeaveLink />}
      primary={can('finance.expense.submit', 'own') ? <NewClaimLink /> : null}
    >
      <Suspense fallback={wait}>
        <ForYouToDo months={months} claims={claims} today={today} companies={companies} />
      </Suspense>
      {/* By the room against the size of the text, so that twice the text goes under one another. */}
      <div className="@container min-w-0">
        <div className="grid min-w-0 items-start gap-x-9 gap-y-7 @lg:grid-cols-2 @4xl:grid-cols-3">
          {leave === undefined ? null : (
            <div className="flex min-w-0 flex-col gap-7">
              <Suspense fallback={wait}>
                <LeaveLeft leave={leave} companies={companies} />
              </Suspense>
            </div>
          )}
          <div className="flex min-w-0 flex-col gap-7">
            <Suspense fallback={wait}>
              <MonthSoFar months={months} month={monthOfDay(today)} companies={companies} />
            </Suspense>
          </div>
          <Suspense fallback={wait}>
            <MoneyToYou claims={claims} />
          </Suspense>
        </div>
      </div>
    </MyWorkPage>
  );
}

/**
 * The months to look at of every company whose staff list has the person: the first company's, this
 * month first, whose answer names the others, and then theirs.
 */
async function readOwnMonths(today: string) {
  const months = monthsToLookAt(today);
  const first = await Promise.all(months.map((month) => readMyAttendanceMonth({ month })));
  const [now] = first;
  if (now?.ok !== true) return first;
  const others = now.data.records.filter((r) => r.employeeId !== now.data.employeeId);
  const theirs = await Promise.all(
    others.flatMap(({ employeeId }) =>
      months.map((month) => readMyAttendanceMonth({ month, employeeId })),
    ),
  );
  return [...first, ...theirs];
}

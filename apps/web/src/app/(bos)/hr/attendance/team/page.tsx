import type { AttendanceToDecideDto } from '@shakti/contracts';
import { EmptyState } from '@shakti/ui';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  listAttendanceToDecide,
  readAttendanceDayCounts,
  readTeamAttendanceDay,
  readTeamAttendanceMonth,
} from '../../../../../actions/attendance';
import type { ActionResult } from '../../../../../actions/result';
import { ListPlace } from '../../../../../components/finance/list-place';
import { AttendanceToDecide } from '../../../../../components/hr/attendance-to-decide';
import { DayChoice } from '../../../../../components/hr/day-choice';
import { MonthSteps } from '../../../../../components/hr/month-calendar';
import { DaySummary, TeamDay } from '../../../../../components/hr/team-day';
import { TeamMonth } from '../../../../../components/hr/team-month';
import { GrowList } from '../../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { ListFilters } from '../../../../../components/shell/list-filters';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import {
  dateParam,
  offeredMonths,
  TEAM_VIEWS,
  teamAttendanceHref,
  teamViewOf,
  type TeamView,
} from '../../../../../screens/attendance';
import { dayWithName } from '../../../../../screens/calendar-days';
import { formatCount } from '../../../../../screens/format';
import { readGrown, stepsParam } from '../../../../../screens/grown-list';
import { istToday } from '../../../../../screens/ist';
import { moneyCompany } from '../../../../../screens/money-company';
import { firstFailure } from '../../../../../screens/result';
import { istMonth, monthParam } from '../../../../../screens/stock-valuation';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('hr-attendance-team'),
    (await getTranslations('teamAttendance'))('title'),
  );
}

/** What one view needs: how much of its list, and how the list is asked to grow. */
interface ViewProps {
  entityId: number;
  /** What `?company=` holds, when the address names one. */
  company: string | undefined;
  steps: number;
  more: (show: string) => Route;
}

/**
 * Attendance for whoever leads people or runs HR (docs/runs/phase7/vs-people.md point 16, PRD
 * HR-01), one company at a time and in three views: what waits for the reader, a day (`?date=`,
 * today unless named) and a month (`?month=`).
 */
export default async function TeamAttendancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('hr-attendance-team'));
  const query = await searchParams;
  const { entityId, param, choice } = moneyCompany(screen, query.company);
  const steps = stepsParam(query.show);
  const now = new Date();
  const today = istToday(now);
  const [t, queue] = await Promise.all([
    getTranslations('teamAttendance'),
    readGrown<
      AttendanceToDecideDto,
      { items: AttendanceToDecideDto[]; nextCursor: string | null; waiting: number }
    >(teamViewOf(query) === 'decide' ? steps : 1, async ({ cursor }) => {
      const page = await listAttendanceToDecide({
        entityId,
        ...(cursor == null ? {} : { cursor }),
      });
      if (!page.ok) return page;
      const { counts, rows, nextCursor } = page.data;
      return {
        ok: true,
        data: { items: rows, nextCursor, waiting: counts.checkIns + counts.corrections },
      };
    }),
  ]);
  const waiting = queue.ok ? queue.data.waiting : undefined;
  // Someone who reads a whole company without deciding for it (a Project Manager) has nothing to
  // decide unless they manage a person: the view stands there only while something waits.
  const decides =
    screen.can('hr.attendance.manage', 'all') || !screen.can('hr.attendance.read', 'entity');
  const tabs = TEAM_VIEWS.filter((v) => v !== 'decide' || decides || (waiting ?? 0) > 0);
  const asked = teamViewOf(query) ?? 'decide';
  const view = tabs.includes(asked) ? asked : 'day';
  const months = offeredMonths(istMonth(now));
  const askedMonth = monthParam(query.month);
  const month =
    askedMonth !== undefined && months.includes(askedMonth) ? askedMonth : (months[0] ?? '');
  const askedDay = dateParam(query.date);
  const day = askedDay !== undefined && askedDay <= today ? askedDay : today;
  const place = { view, company: param };
  const props = {
    entityId,
    company: param,
    steps,
    more: (show: string) =>
      teamAttendanceHref({
        ...place,
        ...(view === 'day' && day !== today ? { date: day } : {}),
        ...(view === 'month' && month !== months[0] ? { month } : {}),
        show,
      }),
  };
  const queueFailure = firstFailure(queue);

  return (
    <Page
      title={t('title')}
      description={`${dayWithName(today, 'long')}.`}
      tabs={
        <PageTabs label={t('tabsLabel')}>
          {tabs.map((name) => (
            <PageTab
              key={name}
              asChild
              current={name === view}
              {...(name === 'decide' && waiting !== undefined
                ? {
                    count: formatCount(waiting),
                    ...(waiting > 0 ? { urgentText: t('urgent') } : {}),
                  }
                : {})}
            >
              <Link href={teamAttendanceHref({ view: name, company: param })} scroll={false}>
                {t(`tabs.${name}`)}
              </Link>
            </PageTab>
          ))}
        </PageTabs>
      }
    >
      {choice === undefined ? null : (
        <ListFilters
          label={t('filters')}
          startsOver={['show']}
          filters={[{ param: 'company', label: t('company'), ...choice }]}
        />
      )}
      {view !== 'decide' ? null : queueFailure !== undefined ? (
        <ReadFailed title={t('failed.decide')} failure={queueFailure} />
      ) : queue.ok ? (
        <ListPlace label={t('tabs.decide')}>
          {queue.data.items.length === 0 ? (
            <EmptyState title={t('decide.emptyTitle')} message={t('decide.emptyNote')} />
          ) : (
            <AttendanceToDecide rows={queue.data.items} company={param} today={today} />
          )}
          <GrowList
            shown={queue.data.items.length}
            steps={steps}
            more={queue.data.nextCursor !== null}
            href={props.more(String(steps + 1))}
          />
        </ListPlace>
      ) : null}
      {view === 'day' ? <DayView {...props} day={day} today={today} /> : null}
      {view === 'month' ? <MonthView {...props} month={month} months={months} /> : null}
    </Page>
  );
}

/** A view's list, or why it did not load, or that there is nobody in it. */
async function PeopleList<T>({
  read,
  view,
  steps,
  more,
  children,
}: Pick<ViewProps, 'steps' | 'more'> & {
  read: ActionResult<{ items: T[]; nextCursor: string | null }>;
  view: Exclude<TeamView, 'decide'>;
  children: (rows: readonly T[]) => ReactNode;
}) {
  const t = await getTranslations('teamAttendance');
  if (!read.ok) {
    const failure = firstFailure(read);
    return failure === undefined ? null : (
      <ReadFailed title={t(`failed.${view}`)} failure={failure} />
    );
  }
  const { items, nextCursor } = read.data;
  if (items.length === 0) {
    return <EmptyState title={t(`${view}.emptyTitle`)} message={t('day.emptyNote')} />;
  }
  return (
    <>
      {children(items)}
      <GrowList
        shown={items.length}
        steps={steps}
        more={nextCursor !== null}
        href={more(String(steps + 1))}
      />
    </>
  );
}

async function DayView({
  entityId,
  company,
  steps,
  more,
  day,
  today,
}: ViewProps & { day: string; today: string }) {
  const [counts, read] = await Promise.all([
    readAttendanceDayCounts({ entityId, date: day }),
    readGrown(steps, async ({ cursor }) => {
      const page = await readTeamAttendanceDay({ entityId, date: day, cursor: cursor ?? null });
      if (!page.ok) return page;
      return { ok: true, data: { items: page.data.rows, nextCursor: page.data.nextCursor } };
    }),
  ]);
  return (
    <>
      <DayChoice day={day} today={today} company={company} />
      {/* The counts only add to the list, so without them the list still stands. */}
      {counts.ok && read.ok ? <DaySummary counts={counts.data} past={day < today} /> : null}
      <PeopleList read={read} view="day" steps={steps} more={more}>
        {(rows) => <TeamDay day={day} today={today} rows={rows} />}
      </PeopleList>
    </>
  );
}

async function MonthView({
  entityId,
  company,
  steps,
  more,
  month,
  months,
}: ViewProps & { month: string; months: readonly string[] }) {
  const words = await getTranslations('myWork.attendance.steps');
  const read = await readGrown(steps, async ({ cursor }) => {
    const page = await readTeamAttendanceMonth({ entityId, month, cursor: cursor ?? null });
    if (!page.ok) return page;
    return { ok: true, data: { items: page.data.rows, nextCursor: page.data.nextCursor } };
  });
  return (
    <>
      <MonthSteps
        month={month}
        first={months.at(-1) ?? month}
        last={months[0] ?? month}
        words={{ before: words('before'), after: words('after') }}
        href={Object.fromEntries(
          months.map((m) => [
            m,
            teamAttendanceHref({
              view: 'month',
              company,
              month: m === months[0] ? undefined : m,
            }),
          ]),
        )}
      />
      <PeopleList read={read} view="month" steps={steps} more={more}>
        {(rows) => <TeamMonth month={month} rows={rows} />}
      </PeopleList>
    </>
  );
}

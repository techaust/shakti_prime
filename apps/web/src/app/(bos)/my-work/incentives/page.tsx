import { EmptyState } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listIncentiveMonths, readIncentiveStatement } from '../../../../actions/incentives';
import { MonthSteps } from '../../../../components/hr/month-calendar';
import { MyIncentives } from '../../../../components/my-work/my-incentives';
import { MyWorkPage } from '../../../../components/my-work/my-work-page';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { ListFilters } from '../../../../components/shell/list-filters';
import { navAnyOf, navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { monthsLater } from '../../../../screens/calendar-days';
import { monthParam } from '../../../../screens/incentives';
import { moneyCompany } from '../../../../screens/money-company';
import { myIncentivesHref } from '../../../../screens/my-work';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('my-incentives'),
    (await getTranslations('nav'))('myIncentives'),
    navAnyOf('my-incentives'),
  );
}

/**
 * My work, Incentives (docs/runs/phase7/vs-people.md point 15): the person's own statement of a
 * closed month (`?month=`) of one company (`?company=`), the newest at first.
 */
export default async function MyIncentivesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('my-incentives'));
  if (!navAnyOf('my-incentives').some((g) => screen.can(g.key, g.scope))) notFound();
  const query = await searchParams;
  const { entityId, param, choice } = moneyCompany(screen, query.company);
  const [t, words, closed] = await Promise.all([
    getTranslations('myWork.incentives'),
    getTranslations('myWork'),
    listIncentiveMonths({ entityId }),
  ]);
  const months = closed.ok ? closed.data.months.map((m) => m.month).sort() : [];
  const asked = monthParam(query.month);
  const month = asked !== undefined && months.includes(asked) ? asked : months.at(-1);
  const read =
    month === undefined
      ? undefined
      : await readIncentiveStatement({
          entityId,
          month,
          payeeKind: 'person',
          payeeId: screen.principal.id,
        });
  const failure = firstFailure(closed, ...(read === undefined ? [] : [read]));
  return (
    <MyWorkPage screen={screen} tab="incentives">
      {choice === undefined ? null : (
        <ListFilters
          label={words('company')}
          startsOver={[]}
          filters={[
            {
              param: 'company',
              label: words('company'),
              all: choice.all,
              options: choice.options,
            },
          ]}
        />
      )}
      {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      {closed.ok && month === undefined ? (
        <EmptyState title={t('emptyTitle')} message={t('emptyNote')} />
      ) : null}
      {month === undefined ? null : (
        <MonthSteps
          month={month}
          first={months[0] ?? month}
          last={months.at(-1) ?? month}
          words={{
            before: words('attendance.steps.before'),
            after: words('attendance.steps.after'),
          }}
          href={monthLinks(months, month, param)}
        />
      )}
      {read?.ok === true ? <MyIncentives statement={read.data} /> : null}
    </MyWorkPage>
  );
}

/**
 * Where the steps on both sides of `month` lead: the closed month before and the one after, over
 * any month that was never closed.
 */
function monthLinks(months: readonly string[], month: string, company: string | undefined) {
  const to = (closed: string | undefined) =>
    myIncentivesHref(closed === months.at(-1) ? undefined : closed, company);
  return {
    [monthsLater(month, -1)]: to(months.findLast((m) => m < month)),
    [monthsLater(month, 1)]: to(months.find((m) => m > month)),
  };
}

import { EmptyState, Skeleton } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { getLeaveScreen } from '../../../../actions/hr';
import { ListPlace } from '../../../../components/finance/list-place';
import { AwayStrip } from '../../../../components/hr/away-strip';
import { LeaveToDecide } from '../../../../components/hr/leave-to-decide';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { ListFilters } from '../../../../components/shell/list-filters';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { istToday } from '../../../../screens/ist';
import { moneyCompany } from '../../../../screens/money-company';
import { MY_LEAVE_HREF } from '../../../../screens/my-work';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('hr-leave'), (await getTranslations('leaveToDecide'))('title'));
}

/**
 * Leave to decide (docs/runs/phase7/vs-people.md point 17, PRD HR-02): what waits for the reader,
 * and who is away in these two weeks. A person's own leave stood here once, so whoever decides
 * none is led to it under My work.
 */
export default async function LeaveToDecidePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { can } = await screenAccess();
  if (!can('hr.leave.approve', 'team') && can('hr.leave.request', 'own')) redirect(MY_LEAVE_HREF);
  const screen = await screenAccess(navRequires('hr-leave'));
  const query = await searchParams;
  const { entityId, choice } = moneyCompany(screen, query.company);
  const [t, read] = await Promise.all([getTranslations('leaveToDecide'), getLeaveScreen()]);
  const failure = firstFailure(read);
  // What goes to the reader first; then what others answer, which the reader's role may too.
  const rows = read.ok
    ? read.data.toDecide.toSorted((a, b) => Number(b.yours) - Number(a.yours))
    : [];
  const today = istToday(new Date());
  return (
    <Page
      title={t('title')}
      description={
        read.ok ? t('waiting', { count: new Set(rows.map((r) => r.employeeId)).size }) : undefined
      }
    >
      {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      {read.ok ? (
        <ListPlace label={t('title')}>
          {rows.length === 0 ? (
            <EmptyState title={t('emptyTitle')} message={t('emptyNote')} />
          ) : (
            <LeaveToDecide
              rows={rows}
              companies={choice === undefined ? undefined : companyNames(screen.access)}
              plans={can('projects.schedule.write', 'entity')}
            />
          )}
        </ListPlace>
      ) : null}
      {choice === undefined ? null : (
        <ListFilters
          label={t('strip.filters')}
          startsOver={[]}
          filters={[{ param: 'company', label: t('strip.company'), ...choice }]}
        />
      )}
      <Suspense key={entityId} fallback={<Skeleton className="h-40 w-full" />}>
        <AwayStrip
          entityId={entityId}
          around={today}
          today={today}
          waiting={rows}
          title={t('strip.title')}
        />
      </Suspense>
    </Page>
  );
}

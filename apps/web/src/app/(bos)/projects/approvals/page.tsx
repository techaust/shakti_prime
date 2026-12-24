import { Button, EmptyState } from '@shakti/ui';
import { PapersIcon } from '@shakti/ui/icons';
import { ListSkeleton } from '@shakti/ui/skeletons';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { loadApprovalsQueue } from '../../../../actions/approvals';
import { testNow } from '../../../../actions/support';
import { ApprovalsList } from '../../../../components/approvals/approvals-list';
import { QueueFilters } from '../../../../components/approvals/queue-filters';
import { SideTabs } from '../../../../components/approvals/side-tabs';
import { ReadFailed } from '../../../../components/projects/read-failed';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { approvalsAddress, approvalsHref } from '../../../../screens/approvals';
import { istDay } from '../../../../screens/ist';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('projects-approvals'),
    (await getTranslations('approvals'))('title'),
  );
}

type Address = ReturnType<typeof approvalsAddress>;
type Queue = ReturnType<typeof loadApprovalsQueue>;

/**
 * Papers and approvals (docs/runs/phase7/vs-visits.md, points 11 and 12) of every company chosen:
 * what the person does about papers, approvals and checks, and what waits for others. One read
 * gives the rows and both counts.
 */
export default async function ApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('projects-approvals'));
  const address = approvalsAddress(await searchParams);
  const { side, filters } = address;
  if (filters.entityId !== undefined && !principal.entityIds.includes(filters.entityId)) notFound();
  const names = companyNames(access);
  const companies =
    principal.entityIds.length > 1
      ? Object.fromEntries(principal.entityIds.map((id) => [id, names[id] ?? '']))
      : undefined;
  const queue = loadApprovalsQueue({ side, ...filters });
  const t = await getTranslations('approvals');
  return (
    <Page
      title={t('title')}
      tabs={
        <Suspense fallback={<SideTabs side={side} filters={filters} />}>
          <CountedTabs {...address} queue={queue} />
        </Suspense>
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        <QueueFilters companies={companies} />
        <Suspense key={side} fallback={<ListSkeleton label={t('loading')} rows={6} />}>
          <List
            {...address}
            queue={queue}
            companies={filters.entityId === undefined ? companies : undefined}
          />
        </Suspense>
      </div>
    </Page>
  );
}

async function CountedTabs({ side, filters, queue }: Address & { queue: Queue }) {
  const read = await queue;
  return (
    <SideTabs side={side} filters={filters} counts={read.ok ? read.data.counts : undefined} />
  );
}

async function List({
  side,
  filters,
  queue,
  companies,
}: Address & { queue: Queue; companies: Readonly<Record<number, string>> | undefined }) {
  const read = await queue;
  if (!read.ok) return <ReadFailed failure={firstFailure(read)} />;
  const { rows, nextCursor, counts } = read.data;
  if (rows.length > 0) {
    return (
      <ApprovalsList
        side={side}
        first={rows}
        cursor={nextCursor}
        read={{ side, ...filters }}
        filters={filters}
        today={istDay((await testNow()) ?? new Date())}
        companies={companies}
      />
    );
  }
  const t = await getTranslations('approvals.empties');
  if (Object.keys(filters).length > 0) {
    return (
      <EmptyState
        icon={<PapersIcon />}
        title={t('foundTitle')}
        message={t('found')}
        action={
          <Button asChild variant="secondary">
            <Link href={approvalsHref(side)}>{t('clear')}</Link>
          </Button>
        }
      />
    );
  }
  return side === 'waiting' ? (
    <EmptyState icon={<PapersIcon />} title={t('waitingTitle')} message={t('waiting')} />
  ) : (
    <EmptyState
      icon={<PapersIcon />}
      title={t('todoTitle')}
      message={t('todo')}
      action={
        counts.waiting === 0 ? undefined : (
          <Button asChild variant="secondary">
            <Link href={approvalsHref('waiting')}>{t('seeWaiting')}</Link>
          </Button>
        )
      }
    />
  );
}

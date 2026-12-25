import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import { Button, EmptyState } from '@shakti/ui';
import { PapersIcon } from '@shakti/ui/icons';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { loadPaperToCheck } from '../../../../../../actions/approvals';
import { PaperForm } from '../../../../../../components/approvals/paper-form';
import { ReadFailed } from '../../../../../../components/projects/read-failed';
import { DrawnFor } from '../../../../../../components/shell/drawn-for';
import { Page } from '../../../../../../components/shell/page';
import { navRequires } from '../../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../../screens/access';
import {
  approvalsAddress,
  approvalsHref,
  type ApprovalsFilters,
} from '../../../../../../screens/approvals';
import { formatDate, formatTime } from '../../../../../../screens/format';
import { visitName } from '../../../../../../screens/open-visit';
import { firstFailure } from '../../../../../../screens/result';
import { isId } from '../../../../../../screens/schedule';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ entityId: string; intakeId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The paper the address names, read once for the page and its title. */
const readPaper = cache((entityId: number, intakeId: string, companyOnly: boolean, q?: string) =>
  loadPaperToCheck({ entityId, intakeId, companyOnly, ...(q === undefined ? {} : { q }) }),
);

async function openPaper({ params, searchParams }: Props) {
  const { principal } = await screenAccess(navRequires('projects-approvals'));
  const { entityId: company, intakeId } = await params;
  const entityId = Number(company);
  if (!principal.entityIds.includes(entityId) || !isId(intakeId)) notFound();
  const asked = approvalsAddress(await searchParams).filters;
  // The filters of another company would send the next paper elsewhere than this one's list.
  const filters: ApprovalsFilters = asked.entityId === undefined ? asked : { ...asked, entityId };
  const read = await readPaper(entityId, intakeId, filters.entityId !== undefined, filters.q);
  return { read, filters };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const t = await getTranslations('approvals.paper');
  const own = await screenTitle(navRequires('projects-approvals'), t('title'));
  // Somebody who may not open the queue gets the app's own name, and nothing is read for them.
  if (own.title === undefined) return own;
  const { read } = await openPaper(props);
  return read.ok ? { title: t('tab', { name: await visitName(read.data) }) } : own;
}

/**
 * Check a paper (docs/runs/phase7/vs-visits.md, point 13): the paper a customer sent on WhatsApp
 * beside what it is filed as.
 */
export default async function PaperPage(props: Props) {
  const { read, filters } = await openPaper(props);
  const t = await getTranslations('approvals.paper');
  const back = { href: approvalsHref('todo', filters), label: t('backToList') };
  if (!read.ok) {
    return (
      <Page title={t('title')} back={back}>
        {read.error === 'document_intake_missing' ? (
          <EmptyState
            icon={<PapersIcon />}
            title={t('goneTitle')}
            message={t('gone')}
            action={
              <Button asChild variant="secondary">
                <Link href={back.href}>{t('backToList')}</Link>
              </Button>
            }
          />
        ) : (
          <ReadFailed failure={firstFailure(read)} />
        )}
      </Page>
    );
  }
  const paper = read.data;
  return (
    <DrawnFor>
      <PaperForm
        // The next paper starts its form afresh.
        key={paper.intakeId}
        paper={paper}
        name={await visitName(paper)}
        description={t('about', {
          left: paper.left,
          own: paper.senderIsCustomer ? 'yes' : 'no',
          date: formatDate(paper.receivedAt),
          time: formatTime(paper.receivedAt),
        })}
        sure={
          paper.confidence !== null &&
          paper.confidence >= WORKSHOP_DEFAULTS.documents.classifyThreshold
        }
        filters={filters}
      />
    </DrawnFor>
  );
}

import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import {
  loadDocumentQueue,
  loadWaitingDocumentCounts,
} from '../../../../actions/document-collection';
import { DocumentQueue } from '../../../../components/documents/document-queue';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('projects-documents'),
    (await getTranslations('documents.queue'))('title'),
  );
}

/**
 * Documents waiting for a person (J7, docs/03-roadmap-appendix/phase4.md §7.5 point 5): for
 * whoever writes projects, the documents customers sent on WhatsApp that the platform did not file.
 * `?company=` is the company shown; the person's other companies with documents waiting are named.
 */
export default async function DocumentQueuePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { access, principal } = await screenAccess(navRequires('projects-documents'));
  const asked = companyParam((await searchParams).company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const t = await getTranslations('documents.queue');
  const names = companyNames(access);
  const companies = principal.entityIds.map((id) => ({ id, name: names[id] ?? String(id) }));
  const entityId = asked ?? companies[0]?.id;
  if (entityId === undefined) notFound();
  const [queue, counts] = await Promise.all([
    loadDocumentQueue({ entityId }),
    companies.length > 1 ? loadWaitingDocumentCounts() : undefined,
  ]);
  const elsewhere = (counts?.ok === true ? counts.data : [])
    .filter((c) => c.entityId !== entityId)
    .map((c) => ({ id: c.entityId, name: names[c.entityId] ?? '', waiting: c.waiting }));
  return (
    <Page title={t('title')} description={t('intro')} width="detail">
      {queue.ok ? (
        <DocumentQueue
          key={entityId}
          companies={companies}
          entityId={entityId}
          initial={queue.data}
          elsewhere={elsewhere}
        />
      ) : (
        <FailureMessage failure={firstFailure(queue)} />
      )}
    </Page>
  );
}

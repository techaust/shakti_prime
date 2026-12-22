import { Button } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { getJobCost } from '../../../../../actions/job-costs';
import { JobCostSheet } from '../../../../../components/finance/job-cost-sheet';
import { FailureMessage } from '../../../../../components/screens/failure';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { companyParam } from '../../../../../screens/customers';
import { formatDate } from '../../../../../screens/format';
import { jobCostsHref } from '../../../../../screens/job-costs';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('finance-job-costs'),
    (await getTranslations('finance.jobCosts'))('title'),
  );
}

/**
 * One job's sheet (FN6, docs/03-roadmap-appendix/phase5.md §8.2): `?company=` names the order's
 * company. The same guard as Job costs; an order the caller may not read, or an address that names
 * none, shows the not-found screen.
 */
export default async function JobCostPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, activeEntityId } = await screenAccess(navRequires('finance-job-costs'));
  const [{ orderId }, query] = await Promise.all([params, searchParams]);
  if (!UUID.test(orderId)) notFound();
  const entityId = companyParam(query.company) ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined || !principal.entityIds.includes(entityId)) notFound();
  const result = await getJobCost({ entityId, orderId });
  if (!result.ok && ['order_missing', 'forbidden'].includes(result.error)) notFound();
  const t = await getTranslations('finance.jobCosts');
  const back = (
    <Button asChild variant="secondary">
      <Link href={jobCostsHref(entityId, {})}>{t('sheet.back')}</Link>
    </Button>
  );
  if (!result.ok) {
    return (
      <Page title={t('title')} width="detail" actions={back}>
        <FailureMessage failure={firstFailure(result)} />
      </Page>
    );
  }
  const sheet = result.data;
  const day = sheet.confirmedAt === null ? null : formatDate(sheet.confirmedAt);
  const time = (chunks: ReactNode) => (
    <time dateTime={sheet.confirmedAt ?? undefined}>{chunks}</time>
  );
  return (
    <Page
      width="detail"
      title={sheet.soNo}
      description={
        day === null
          ? t('sheet.introNotConfirmed', { order: sheet.soNo })
          : sheet.customerName === null
            ? t.rich('sheet.introNoCustomer', { order: sheet.soNo, day, time })
            : t.rich('sheet.intro', { order: sheet.soNo, customer: sheet.customerName, day, time })
      }
      actions={back}
    >
      <JobCostSheet sheet={sheet} />
    </Page>
  );
}

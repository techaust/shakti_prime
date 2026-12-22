import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listLinkedVouchers, listReconQueue } from '../../../../actions/reconciliation';
import { ReconciliationScreen } from '../../../../components/finance/reconciliation-screen';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { RECON_PAGE_SIZE } from '../../../../screens/reconciliation';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('reconciliation'),
    (await getTranslations('reconciliation'))('title'),
  );
}

/**
 * Reconciliation (TC3, docs/03-roadmap-appendix/phase5.md §7.1, `finance.recon.write`): one
 * company's Tally records the platform could not match, which Accounts link to their orders, and
 * the records linked, to unlink one linked wrongly. The company is the one being viewed, or the
 * one chosen with `?company=` among the request's companies.
 */
export default async function ReconciliationPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, activeEntityId } = await screenAccess(navRequires('reconciliation'));
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const t = await getTranslations('reconciliation');
  const names = companyNames(access);
  const [waiting, linked] = await Promise.all([
    listReconQueue({ entityId, limit: RECON_PAGE_SIZE }),
    listLinkedVouchers({ entityId, limit: RECON_PAGE_SIZE }),
  ]);
  return (
    <Page title={t('title')} description={t('intro')}>
      {waiting.ok && linked.ok ? (
        <ReconciliationScreen
          key={entityId}
          entityId={entityId}
          initialWaiting={waiting.data}
          initialLinked={linked.data}
          companies={Object.fromEntries(
            principal.entityIds.map((id) => [id, names[id] ?? String(id)]),
          )}
        />
      ) : (
        <FailureMessage failure={firstFailure(waiting, linked)} />
      )}
    </Page>
  );
}

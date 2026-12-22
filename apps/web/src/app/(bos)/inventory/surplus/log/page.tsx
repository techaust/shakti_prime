import { hasGrant } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { findDeliveredDispatch, readReturnSource } from '../../../../../actions/returns';
import { LogLeftoversForm } from '../../../../../components/returns/log-leftovers-form';
import { FailureMessage } from '../../../../../components/screens/failure';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { companyParam } from '../../../../../screens/customers';
import { firstFailure } from '../../../../../screens/result';
import { stockCompanies } from '../../returns/companies';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-surplus'),
    (await getTranslations('returns'))('log.title'),
  );
}

/**
 * Log leftovers (docs/03-roadmap-appendix/phase3.md §9.1): the items a delivered delivery or
 * collection carried, named by its id (`?dispatch=`, from its sheet) or its number
 * (`?dispatchNo=`, from Leftover stock), in the company of `?company=`; for a holder of
 * `inventory.stock.adjust` there. A number that names no delivered dispatch says so.
 */
export default async function LogLeftoversPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('inventory-surplus'));
  const query = await searchParams;
  const companies = stockCompanies(principal, access.entities);
  const entityId = companyParam(query.company);
  if (entityId === undefined || !(entityId in companies)) notFound();
  const grants = access.entities.find((e) => e.entityId === entityId)?.grants ?? [];
  if (!hasGrant(grants, 'inventory.stock.adjust', 'entity')) notFound();
  const t = await getTranslations('returns');
  let dispatchId = typeof query.dispatch === 'string' ? query.dispatch : undefined;
  const typed = typeof query.dispatchNo === 'string' ? query.dispatchNo.trim() : '';
  if (dispatchId === undefined && /^[1-9][0-9]{0,8}$/.test(typed)) {
    const found = await findDeliveredDispatch({ entityId, dispatchNo: Number(typed) });
    if (found.ok && found.data.dispatchId !== null) dispatchId = found.data.dispatchId;
  }
  if (dispatchId === undefined || !UUID.test(dispatchId)) {
    return (
      <Page title={t('log.title')}>
        <p className="text-text-muted">{t('log.noDispatch', { number: typed })}</p>
      </Page>
    );
  }
  const result = await readReturnSource({ entityId, kind: 'customer', dispatchId });
  if (!result.ok) {
    if (result.error === 'dispatch_missing') notFound();
    return (
      <Page title={t('log.title')}>
        <FailureMessage failure={firstFailure(result)} />
      </Page>
    );
  }
  const source = result.data;
  return (
    <Page
      title={t('log.heading', { number: source.sourceNo })}
      description={t('log.intro', { hub: source.hubName })}
    >
      {source.open ? (
        <LogLeftoversForm source={source} />
      ) : (
        <p className="text-text-muted">{t('log.notDelivered')}</p>
      )}
    </Page>
  );
}

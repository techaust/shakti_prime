import { hasGrant, type ReturnSourceDto } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ActionResult } from '../../../../../actions/result';
import { readReturnSource } from '../../../../../actions/returns';
import { ReturnForm } from '../../../../../components/returns/return-form';
import { FailureMessage } from '../../../../../components/screens/failure';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { companyParam } from '../../../../../screens/customers';
import { firstFailure } from '../../../../../screens/result';
import { stockCompanies } from '../companies';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-returns'),
    (await getTranslations('returns'))('form.title'),
  );
}

/**
 * Record a return (docs/03-roadmap-appendix/phase3.md §9.1): from a delivered dispatch
 * (`?dispatch=`, with `inventory.stock.adjust`) or a posted receipt (`?receipt=`, with
 * `procurement.grn.write`), in the company named by `?company=`. Anything else shows the not-found
 * screen; the command checks every line again.
 */
export default async function NewReturnPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('inventory-returns'));
  const query = await searchParams;
  const companies = stockCompanies(principal, access.entities);
  const entityId = companyParam(query.company);
  if (entityId === undefined || !(entityId in companies)) notFound();
  const grants = access.entities.find((e) => e.entityId === entityId)?.grants ?? [];
  const dispatchId = typeof query.dispatch === 'string' ? query.dispatch : undefined;
  const receiptId = typeof query.receipt === 'string' ? query.receipt : undefined;
  let result: ActionResult<ReturnSourceDto>;
  if (dispatchId !== undefined && UUID.test(dispatchId)) {
    if (!hasGrant(grants, 'inventory.stock.adjust', 'entity')) notFound();
    result = await readReturnSource({ entityId, kind: 'customer', dispatchId });
  } else if (receiptId !== undefined && UUID.test(receiptId)) {
    if (!hasGrant(grants, 'procurement.grn.write', 'entity')) notFound();
    result = await readReturnSource({ entityId, kind: 'supplier', goodsReceiptId: receiptId });
  } else {
    notFound();
  }
  const t = await getTranslations('returns');
  if (!result.ok) {
    if (result.error === 'dispatch_missing' || result.error === 'return_receipt_invalid')
      notFound();
    return (
      <Page title={t('form.title')}>
        <FailureMessage failure={firstFailure(result)} />
      </Page>
    );
  }
  const source = result.data;
  return (
    <Page
      title={
        source.kind === 'customer'
          ? t('form.customerHeading', { number: source.sourceNo })
          : t('form.supplierHeading', { number: source.sourceNo })
      }
      description={
        source.kind === 'customer'
          ? t('form.customerIntro', { hub: source.hubName })
          : t('form.supplierIntro', { hub: source.hubName })
      }
    >
      {source.open ? (
        <ReturnForm source={source} />
      ) : (
        <p className="text-text-muted">{t(`form.closed.${source.kind}`)}</p>
      )}
    </Page>
  );
}

import type { ReturnSourceDto } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ActionResult } from '../../../../../actions/result';
import { readReturnSource } from '../../../../../actions/returns';
import { SourceClosed, SourceFinder } from '../../../../../components/returns/source-finder';
import { SourceForm } from '../../../../../components/returns/source-form';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { companyParam } from '../../../../../screens/customers';
import { withQuery } from '../../../../../screens/grown-list';
import { firstFailure } from '../../../../../screens/result';
import { RETURN_NEW_PATH } from '../../../../../screens/returns';
import { sourceCompanies } from '../companies';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-returns'),
    (await getTranslations('returns'))('find.returnTitle'),
  );
}

/**
 * Record a return (docs/03-roadmap-appendix/phase3.md §9.1): the last deliveries to choose from, or
 * with `?to=vendor` the last receipts, and then what comes back of the one chosen (`?dispatch=`,
 * with `inventory.stock.adjust`, or `?receipt=`, with `procurement.grn.write`, in the company named
 * by `?company=`). The command checks every line again.
 */
export default async function NewReturnPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('inventory-returns'));
  const query = await searchParams;
  const id = query.dispatch ?? query.receipt;
  const vendor = query.dispatch === undefined && (query.receipt ?? query.to) !== undefined;
  const purpose = vendor ? 'supplier' : 'customer';
  if (id === undefined) {
    // A person who may start only one of the two is shown that one.
    const customer = sourceCompanies('customer', principal, access.entities);
    const supplier = sourceCompanies('supplier', principal, access.entities);
    const customers = Object.keys(customer).length > 0;
    const shown = vendor || (query.to === undefined && !customers) ? 'supplier' : 'customer';
    const companies = shown === 'supplier' ? supplier : customer;
    return (
      <SourceFinder
        purpose={shown}
        query={query}
        companies={companies}
        inAll={principal.entityIds.every((each) => each in companies)}
        both={customers && Object.keys(supplier).length > 0}
      />
    );
  }
  const entityId = companyParam(query.company);
  if (
    entityId === undefined ||
    !(entityId in sourceCompanies(purpose, principal, access.entities)) ||
    typeof id !== 'string' ||
    !UUID.test(id)
  ) {
    notFound();
  }
  const result: ActionResult<ReturnSourceDto> = await readReturnSource(
    vendor
      ? { entityId, kind: 'supplier', goodsReceiptId: id }
      : { entityId, kind: 'customer', dispatchId: id },
  );
  const t = await getTranslations('returns');
  const back = {
    href: withQuery(RETURN_NEW_PATH, { to: vendor ? 'vendor' : undefined }),
    label: vendor ? t('form.anotherReceipt') : t('form.anotherDelivery'),
  };
  if (!result.ok) {
    if (result.error === 'dispatch_missing' || result.error === 'return_receipt_invalid')
      notFound();
    return (
      <Page width="form" title={t('find.returnTitle')} back={back}>
        <ReadFailed
          title={t('form.failed')}
          failure={firstFailure(result) ?? { error: 'internal', attempt: 0 }}
        />
      </Page>
    );
  }
  const source = result.data;
  if (!source.open) {
    return (
      <SourceClosed
        title={t(`form.heading.${purpose}`, { number: source.sourceNo })}
        message={t(`form.closed.${purpose}`)}
        back={back}
      />
    );
  }
  return (
    <DrawnFor>
      <SourceForm source={source} purpose={purpose} back={back} />
    </DrawnFor>
  );
}
